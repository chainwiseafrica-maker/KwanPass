#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, BytesN, Env, MuxedAddress,
};

const BPS_SCALE: i128 = 10_000;
const DAY_IN_LEDGERS: u32 = 17_280;
const PERSISTENT_BUMP: u32 = 30 * DAY_IN_LEDGERS;
const PERSISTENT_THRESHOLD: u32 = PERSISTENT_BUMP - DAY_IN_LEDGERS;
const INSTANCE_BUMP: u32 = 7 * DAY_IN_LEDGERS;
const INSTANCE_THRESHOLD: u32 = INSTANCE_BUMP - DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Unauthorized = 1,
    InvalidAmount = 2,
    SplitMismatch = 3,
    Overflow = 4,
    NothingToWithdraw = 5,
    Replay = 6,
    NotConfigured = 7,
    Insolvent = 8,
    DriverShareNotAllowed = 9,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Split {
    pub operator_bps: u32,
    pub driver_bps: u32,
    pub union_bps: u32,
    pub platform_bps: u32,
}

#[contracttype]
enum DataKey {
    Admin,
    Sac,
    Platform,
    Union,
    FareEngine,
    TaxiTariff,
    Outstanding,
    Split(Address),
    Pending(Address),
    Trip(BytesN<32>),
}

#[contractevent]
pub struct Settle {
    #[topic]
    pub operator: Address,
    #[topic]
    pub instant: bool,
    pub driver: Address,
    pub amount: i128,
    pub operator_amount: i128,
    pub driver_amount: i128,
    pub union_amount: i128,
    pub platform_amount: i128,
}

#[contractevent]
pub struct Withdraw {
    #[topic]
    pub recipient: Address,
    pub amount: i128,
}

#[contract]
pub struct Settlement;

struct Shares {
    operator: i128,
    driver: i128,
    union_share: i128,
    platform: i128,
}

fn fail(env: &Env, error: Error) -> ! {
    panic_with_error!(env, error);
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
}

fn require_admin(env: &Env, admin: &Address) {
    admin.require_auth();
    let stored: Address = env
        .storage()
        .instance()
        .get(&DataKey::Admin)
        .unwrap_or_else(|| fail(env, Error::NotConfigured));
    if admin != &stored {
        fail(env, Error::Unauthorized);
    }
}

fn require_settler(env: &Env, caller: &Address) {
    caller.require_auth();
    let fare: Option<Address> = env.storage().instance().get(&DataKey::FareEngine);
    let taxi: Option<Address> = env.storage().instance().get(&DataKey::TaxiTariff);
    let allowed = fare.as_ref() == Some(caller) || taxi.as_ref() == Some(caller);
    if !allowed {
        fail(env, Error::Unauthorized);
    }
}

fn split_of(env: &Env, operator: &Address) -> Split {
    env.storage()
        .persistent()
        .get(&DataKey::Split(operator.clone()))
        .unwrap_or_else(|| fail(env, Error::NotConfigured))
}

fn part(env: &Env, amount: i128, bps: u32) -> i128 {
    amount
        .checked_mul(i128::from(bps))
        .and_then(|value| value.checked_div(BPS_SCALE))
        .unwrap_or_else(|| fail(env, Error::Overflow))
}

/// Floor-divide each leg, then add the leftover stroops to the operator.
fn shares_of(env: &Env, amount: i128, split: &Split) -> Shares {
    let mut operator = part(env, amount, split.operator_bps);
    let driver = part(env, amount, split.driver_bps);
    let union_share = part(env, amount, split.union_bps);
    let platform = part(env, amount, split.platform_bps);
    let sum = operator
        .checked_add(driver)
        .and_then(|value| value.checked_add(union_share))
        .and_then(|value| value.checked_add(platform))
        .unwrap_or_else(|| fail(env, Error::Overflow));
    let remainder = amount
        .checked_sub(sum)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    operator = operator
        .checked_add(remainder)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    let total = operator
        .checked_add(driver)
        .and_then(|value| value.checked_add(union_share))
        .and_then(|value| value.checked_add(platform))
        .unwrap_or_else(|| fail(env, Error::Overflow));
    if total != amount {
        fail(env, Error::Overflow);
    }
    Shares {
        operator,
        driver,
        union_share,
        platform,
    }
}

fn pending_of(env: &Env, id: &Address) -> i128 {
    let key = DataKey::Pending(id.clone());
    let value = env.storage().persistent().get(&key).unwrap_or(0);
    if env.storage().persistent().has(&key) {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    value
}

fn credit(env: &Env, id: &Address, amount: i128) {
    if amount == 0 {
        return;
    }
    if amount < 0 {
        fail(env, Error::InvalidAmount);
    }
    let key = DataKey::Pending(id.clone());
    let next = pending_of(env, id)
        .checked_add(amount)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    env.storage().persistent().set(&key, &next);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
}

fn require_solvent(env: &Env, amount: i128) {
    let sac: Address = env
        .storage()
        .instance()
        .get(&DataKey::Sac)
        .unwrap_or_else(|| fail(env, Error::NotConfigured));
    let held = TokenClient::new(env, &sac).balance(&env.current_contract_address());
    let outstanding: i128 = env
        .storage()
        .instance()
        .get(&DataKey::Outstanding)
        .unwrap_or(0);
    let next = outstanding
        .checked_add(amount)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    if next > held {
        fail(env, Error::Insolvent);
    }
    env.storage().instance().set(&DataKey::Outstanding, &next);
}

fn apply_shares(env: &Env, operator: &Address, driver: &Address, shares: &Shares) {
    let union_addr: Address = env
        .storage()
        .instance()
        .get(&DataKey::Union)
        .unwrap_or_else(|| fail(env, Error::NotConfigured));
    let platform: Address = env
        .storage()
        .instance()
        .get(&DataKey::Platform)
        .unwrap_or_else(|| fail(env, Error::NotConfigured));
    credit(env, operator, shares.operator);
    credit(env, driver, shares.driver);
    credit(env, &union_addr, shares.union_share);
    credit(env, &platform, shares.platform);
}

#[contractimpl]
impl Settlement {
    /// Admin-guarded upgrade path (guide security checklist). Keeps contract
    /// ids, storage and balances when a fix ships.
    pub fn upgrade(env: Env, admin: Address, new_wasm_hash: BytesN<32>) {
        require_admin(&env, &admin);
        env.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(new_wasm_hash));
    }

    pub fn __constructor(env: Env, admin: Address, kghs_sac: Address, platform_addr: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Sac, &kghs_sac);
        env.storage()
            .instance()
            .set(&DataKey::Platform, &platform_addr);
        env.storage().instance().set(&DataKey::Outstanding, &0_i128);
        bump_instance(&env);
    }

    /// Record the FareEngine and TaxiTariff addresses allowed to settle.
    pub fn set_callers(env: Env, admin: Address, fare_engine: Address, taxi_tariff: Address) {
        require_admin(&env, &admin);
        bump_instance(&env);
        env.storage()
            .instance()
            .set(&DataKey::FareEngine, &fare_engine);
        env.storage()
            .instance()
            .set(&DataKey::TaxiTariff, &taxi_tariff);
    }

    pub fn set_union(env: Env, admin: Address, union_addr: Address) {
        require_admin(&env, &admin);
        bump_instance(&env);
        env.storage().instance().set(&DataKey::Union, &union_addr);
    }

    pub fn set_split(
        env: Env,
        admin: Address,
        operator: Address,
        operator_bps: u32,
        driver_bps: u32,
        union_bps: u32,
        platform_bps: u32,
    ) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let sum = u64::from(operator_bps)
            + u64::from(driver_bps)
            + u64::from(union_bps)
            + u64::from(platform_bps);
        // Weights may sum to less than 10_000. shares_of adds the unpaid
        // basis points and any division dust to the operator.
        if sum > 10_000 {
            fail(&env, Error::SplitMismatch);
        }
        let key = DataKey::Split(operator);
        env.storage().persistent().set(
            &key,
            &Split {
                operator_bps,
                driver_bps,
                union_bps,
                platform_bps,
            },
        );
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    pub fn settle_instant(
        env: Env,
        caller: Address,
        operator: Address,
        driver: Address,
        amount: i128,
        trip_hash: BytesN<32>,
    ) {
        require_settler(&env, &caller);
        bump_instance(&env);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        let trip_key = DataKey::Trip(trip_hash);
        if env.storage().persistent().has(&trip_key) {
            fail(&env, Error::Replay);
        }
        let split = split_of(&env, &operator);
        let shares = shares_of(&env, amount, &split);
        require_solvent(&env, amount);
        env.storage().persistent().set(&trip_key, &true);
        env.storage()
            .persistent()
            .extend_ttl(&trip_key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        apply_shares(&env, &operator, &driver, &shares);
        Settle {
            operator,
            instant: true,
            driver,
            amount,
            operator_amount: shares.operator,
            driver_amount: shares.driver,
            union_amount: shares.union_share,
            platform_amount: shares.platform,
        }
        .publish(&env);
    }

    pub fn record_operator_accrual(env: Env, caller: Address, operator: Address, amount: i128) {
        require_settler(&env, &caller);
        bump_instance(&env);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        let split = split_of(&env, &operator);
        if split.driver_bps != 0 {
            fail(&env, Error::DriverShareNotAllowed);
        }
        let shares = shares_of(&env, amount, &split);
        require_solvent(&env, amount);
        apply_shares(&env, &operator, &operator, &shares);
        Settle {
            operator: operator.clone(),
            instant: false,
            driver: operator,
            amount,
            operator_amount: shares.operator,
            driver_amount: shares.driver,
            union_amount: shares.union_share,
            platform_amount: shares.platform,
        }
        .publish(&env);
    }

    pub fn withdraw(env: Env, recipient: Address) -> i128 {
        let key = DataKey::Pending(recipient.clone());
        let pending: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        if pending <= 0 {
            fail(&env, Error::NothingToWithdraw);
        }
        Self::withdraw_amount(env, recipient, pending)
    }

    /// Pay `amount` of the recipient's pending balance and leave the rest.
    pub fn withdraw_amount(env: Env, recipient: Address, amount: i128) -> i128 {
        recipient.require_auth();
        bump_instance(&env);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        let key = DataKey::Pending(recipient.clone());
        let pending: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        if amount > pending {
            fail(&env, Error::NothingToWithdraw);
        }
        let outstanding: i128 = env
            .storage()
            .instance()
            .get(&DataKey::Outstanding)
            .unwrap_or(0);
        let next = outstanding
            .checked_sub(amount)
            .unwrap_or_else(|| fail(&env, Error::Overflow));
        env.storage().instance().set(&DataKey::Outstanding, &next);
        env.storage().persistent().set(&key, &(pending - amount));
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        let sac: Address = env
            .storage()
            .instance()
            .get(&DataKey::Sac)
            .unwrap_or_else(|| fail(&env, Error::NotConfigured));
        let token = TokenClient::new(&env, &sac);
        let dest = MuxedAddress::from(recipient.clone());
        token.transfer(&env.current_contract_address(), &dest, &amount);
        Withdraw { recipient, amount }.publish(&env);
        amount
    }

    pub fn pending(env: Env, recipient: Address) -> i128 {
        bump_instance(&env);
        pending_of(&env, &recipient)
    }

    pub fn get_split(env: Env, operator: Address) -> Split {
        bump_instance(&env);
        split_of(&env, &operator)
    }
}

#[cfg(any(test, feature = "testutils"))]
pub mod test_token;

#[cfg(test)]
mod test;
