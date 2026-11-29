#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, Address, BytesN, Env,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const PERSISTENT_BUMP: u32 = 30 * DAY_IN_LEDGERS;
const PERSISTENT_THRESHOLD: u32 = PERSISTENT_BUMP - DAY_IN_LEDGERS;
const INSTANCE_BUMP: u32 = 7 * DAY_IN_LEDGERS;
const INSTANCE_THRESHOLD: u32 = INSTANCE_BUMP - DAY_IN_LEDGERS;
/// Same ceilings as the gateway relay (`services/gateway/src/policy.ts`).
/// A direct RPC caller must not price a longer trip than the relay would sponsor.
const MAX_TRIP_METRES: u32 = 200_000;
const MAX_TRIP_WAIT_SECS: u32 = 7_200;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Unauthorized = 1,
    UnknownTariff = 2,
    Replay = 3,
    InvalidAmount = 4,
    InvalidTariff = 5,
    Overflow = 6,
    NotConfigured = 7,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Tariff {
    pub base: i128,
    pub per_km: i128,
    pub per_min_wait: i128,
}

#[contracttype]
enum DataKey {
    Admin,
    FareEngine,
    Settlement,
    Operator,
    Tariff(u32, u32),
    Trip(BytesN<32>),
    /// Admin allowlist. A driver or validator address the operator has approved.
    Allowed(Address),
    /// One-time grant: this driver may debit this card once. Written only by the
    /// card holder (`authorize_tap`) or by the admin for an allowlisted driver
    /// (`bind_tap`). Absent for cards with no owner.
    TapGrant(u64),
}

#[contractevent]
pub struct PayTrip {
    #[topic]
    pub card: u64,
    #[topic]
    pub driver: Address,
    pub amount: i128,
    pub metres: u32,
    pub wait_secs: u32,
    pub trip_hash: BytesN<32>,
}

#[allow(dead_code)]
#[contractclient(name = "FareInvoke")]
trait FareApi {
    fn debit_for_taxi(env: Env, caller_contract: Address, card: u64, amount: i128);
    fn owner_of(env: Env, card: u64) -> Option<Address>;
}

#[allow(dead_code)]
#[contractclient(name = "SettleInvoke")]
trait SettleApi {
    fn settle_instant(
        env: Env,
        caller: Address,
        operator: Address,
        driver: Address,
        amount: i128,
        trip_hash: BytesN<32>,
    );
}

#[contract]
pub struct TaxiTariff;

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

/// Shared by `quote` and `pay_trip`. Distance and waiting time truncate toward zero.
fn compute_fare(env: &Env, tariff: &Tariff, metres: u32, wait_secs: u32) -> i128 {
    let distance = tariff
        .per_km
        .checked_mul(i128::from(metres))
        .and_then(|value| value.checked_div(1_000))
        .unwrap_or_else(|| fail(env, Error::Overflow));
    let waiting = tariff
        .per_min_wait
        .checked_mul(i128::from(wait_secs))
        .and_then(|value| value.checked_div(60))
        .unwrap_or_else(|| fail(env, Error::Overflow));
    tariff
        .base
        .checked_add(distance)
        .and_then(|value| value.checked_add(waiting))
        .unwrap_or_else(|| fail(env, Error::Overflow))
}

fn fare_engine(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&DataKey::FareEngine)
        .unwrap_or_else(|| fail(env, Error::NotConfigured))
}

fn card_owner(env: &Env, card: u64) -> Option<Address> {
    FareInvoke::new(env, &fare_engine(env)).owner_of(&card)
}

fn driver_allowed(env: &Env, driver: &Address) -> bool {
    let key = DataKey::Allowed(driver.clone());
    let allowed = env.storage().persistent().get(&key).unwrap_or(false);
    if allowed {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    allowed
}

fn write_grant(env: &Env, card: u64, driver: &Address) {
    let key = DataKey::TapGrant(card);
    env.storage().persistent().set(&key, driver);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
}

/// A card with no owner cannot be debited. Otherwise the signer must be the
/// holder, or a one-time grant must name this driver. The grant is consumed.
fn authorize_debit(env: &Env, driver: &Address, card: u64) {
    let Some(owner) = card_owner(env, card) else {
        fail(env, Error::Unauthorized);
    };
    if driver == &owner {
        return;
    }
    let key = DataKey::TapGrant(card);
    let grant: Option<Address> = env.storage().persistent().get(&key);
    match grant {
        Some(bound) if &bound == driver => {
            env.storage().persistent().remove(&key);
        }
        _ => fail(env, Error::Unauthorized),
    }
}

fn load_fare(env: &Env, version: u32, mode: u32, metres: u32, wait_secs: u32) -> i128 {
    if metres > MAX_TRIP_METRES || wait_secs > MAX_TRIP_WAIT_SECS {
        fail(env, Error::InvalidAmount);
    }
    let key = DataKey::Tariff(version, mode);
    let tariff: Tariff = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| fail(env, Error::UnknownTariff));
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    compute_fare(env, &tariff, metres, wait_secs)
}

#[contractimpl]
impl TaxiTariff {
    /// Admin-guarded upgrade path (guide security checklist). Keeps contract
    /// ids, storage and balances when a fix ships.
    pub fn upgrade(env: Env, admin: Address, new_wasm_hash: BytesN<32>) {
        require_admin(&env, &admin);
        env.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(new_wasm_hash));
    }

    pub fn __constructor(env: Env, admin: Address, fare_engine: Address, settlement: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::FareEngine, &fare_engine);
        env.storage()
            .instance()
            .set(&DataKey::Settlement, &settlement);
        bump_instance(&env);
    }

    pub fn set_operator(env: Env, admin: Address, operator: Address) {
        require_admin(&env, &admin);
        bump_instance(&env);
        env.storage().instance().set(&DataKey::Operator, &operator);
    }

    pub fn set_tariff(
        env: Env,
        admin: Address,
        version: u32,
        mode: u32,
        base: i128,
        per_km: i128,
        per_min_wait: i128,
    ) {
        require_admin(&env, &admin);
        bump_instance(&env);
        if base < 0 || per_km < 0 || per_min_wait < 0 {
            fail(&env, Error::InvalidTariff);
        }
        let key = DataKey::Tariff(version, mode);
        env.storage().persistent().set(
            &key,
            &Tariff {
                base,
                per_km,
                per_min_wait,
            },
        );
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    /// Put a driver or validator on the admin allowlist. Allowlisted signers
    /// still cannot debit a card until `bind_tap` names them for that card.
    pub fn allow_driver(env: Env, admin: Address, driver: Address, allowed: bool) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let key = DataKey::Allowed(driver);
        if allowed {
            env.storage().persistent().set(&key, &true);
            env.storage()
                .persistent()
                .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        } else {
            env.storage().persistent().remove(&key);
        }
    }

    /// The card holder authorizes one debit to `driver`. The holder must be
    /// the address stored by FareEngine.bind_card. Cards with no owner fail.
    pub fn authorize_tap(env: Env, holder: Address, card: u64, driver: Address) {
        holder.require_auth();
        bump_instance(&env);
        match card_owner(&env, card) {
            Some(owner) if owner == holder => write_grant(&env, card, &driver),
            _ => fail(&env, Error::Unauthorized),
        }
    }

    /// Admin records that an allowlisted driver or validator was presented this
    /// card. Refuses cards with no owner, so a public card number is not enough.
    pub fn bind_tap(env: Env, admin: Address, card: u64, driver: Address) {
        require_admin(&env, &admin);
        bump_instance(&env);
        if !driver_allowed(&env, &driver) || card_owner(&env, card).is_none() {
            fail(&env, Error::Unauthorized);
        }
        write_grant(&env, card, &driver);
    }

    pub fn quote(env: Env, version: u32, mode: u32, metres: u32, wait_secs: u32) -> i128 {
        bump_instance(&env);
        load_fare(&env, version, mode, metres, wait_secs)
    }

    pub fn get_tariff(env: Env, version: u32, mode: u32) -> Tariff {
        bump_instance(&env);
        let key = DataKey::Tariff(version, mode);
        let tariff: Tariff = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| fail(&env, Error::UnknownTariff));
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        tariff
    }

    /// Debit `card` and settle the trip.
    ///
    /// The driver always signs (they are the payee). That signature is not
    /// enough. The card must have a FareEngine owner, and either the signer
    /// is that owner, or a one-time grant names this driver. The holder
    /// creates the grant with `authorize_tap`. An admin creates it with
    /// `bind_tap`, and only for a driver on the allowlist. A card with
    /// `owner: null` cannot be debited by any account.
    pub fn pay_trip(
        env: Env,
        driver: Address,
        card: u64,
        version: u32,
        mode: u32,
        metres: u32,
        wait_secs: u32,
        trip_hash: BytesN<32>,
    ) -> i128 {
        driver.require_auth();
        bump_instance(&env);
        let trip_key = DataKey::Trip(trip_hash.clone());
        if env.storage().persistent().has(&trip_key) {
            fail(&env, Error::Replay);
        }
        let amount = load_fare(&env, version, mode, metres, wait_secs);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        // Holder signed this call, or a one-time grant names this driver.
        // `owner: null` is always rejected.
        authorize_debit(&env, &driver, card);
        let operator: Address = env
            .storage()
            .instance()
            .get(&DataKey::Operator)
            .unwrap_or_else(|| fail(&env, Error::NotConfigured));
        let fare_engine: Address = env.storage().instance().get(&DataKey::FareEngine).unwrap();
        let settlement: Address = env.storage().instance().get(&DataKey::Settlement).unwrap();
        env.storage().persistent().set(&trip_key, &true);
        env.storage()
            .persistent()
            .extend_ttl(&trip_key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        let me = env.current_contract_address();
        FareInvoke::new(&env, &fare_engine).debit_for_taxi(&me, &card, &amount);
        SettleInvoke::new(&env, &settlement)
            .settle_instant(&me, &operator, &driver, &amount, &trip_hash);
        PayTrip {
            card,
            driver,
            amount,
            metres,
            wait_secs,
            trip_hash,
        }
        .publish(&env);
        amount
    }
}

#[cfg(test)]
mod test;

#[cfg(test)]
mod e2e;
