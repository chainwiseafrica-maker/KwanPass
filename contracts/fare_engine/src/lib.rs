#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token::TokenClient, Address, Env, MuxedAddress,
};

pub const MODE_BUS: u32 = 1;
pub const MODE_TRAIN: u32 = 2;

const BPS_SCALE: i128 = 10_000;
const DAY_SECONDS: u64 = 86_400;
const DAY_IN_LEDGERS: u32 = 17_280;
const PERSISTENT_BUMP: u32 = 30 * DAY_IN_LEDGERS;
const PERSISTENT_THRESHOLD: u32 = PERSISTENT_BUMP - DAY_IN_LEDGERS;
const INSTANCE_BUMP: u32 = 7 * DAY_IN_LEDGERS;
const INSTANCE_THRESHOLD: u32 = INSTANCE_BUMP - DAY_IN_LEDGERS;
const TEMP_BUMP: u32 = DAY_IN_LEDGERS;
const TEMP_THRESHOLD: u32 = TEMP_BUMP - 4_096;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Unauthorized = 1,
    InvalidAmount = 2,
    CardBlocked = 3,
    CapReached = 4,
    InsufficientBalance = 5,
    UnknownMode = 6,
    InvalidCfg = 7,
    Overflow = 8,
    NotRegistered = 9,
    InactiveValidator = 10,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FareCfg {
    pub daily_cap: i128,
    pub bus_fare: i128,
    pub train_fare: i128,
    pub discount_bps: u32,
    pub window_secs: u64,
}

impl FareCfg {
    pub fn defaults() -> Self {
        Self {
            daily_cap: 200_000_000,
            bus_fare: 50_000_000,
            train_fare: 80_000_000,
            discount_bps: 5_000,
            window_secs: 3_600,
        }
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ValidatorReg {
    pub operator: Address,
    pub active: bool,
}

#[contracttype]
enum DataKey {
    Admin,
    Sac,
    Settlement,
    Taxi,
    Cfg,
    Bal(u64),
    Spent(u64, u64),
    Blocked(u64),
    Validator(Address),
    LastBus(u64),
}

#[contractevent]
pub struct TopUp {
    #[topic]
    pub card: u64,
    pub payer: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Tap {
    #[topic]
    pub card: u64,
    #[topic]
    pub mode: u32,
    pub km: u32,
    pub charged: i128,
    pub discounted: bool,
}

#[allow(dead_code)]
#[contractclient(name = "SettlementInvoke")]
trait SettlementApi {
    fn record_operator_accrual(env: Env, caller: Address, operator: Address, amount: i128);
}

#[contract]
pub struct FareEngine;

fn fail(env: &Env, error: Error) -> ! {
    panic_with_error!(env, error);
}

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
}

fn require_admin(env: &Env, admin: &Address) {
    admin.require_auth();
    let stored: Address = env.storage().instance().get(&DataKey::Admin).unwrap_or_else(|| fail(env, Error::Unauthorized));
    if admin != &stored {
        fail(env, Error::Unauthorized);
    }
}

fn cfg_of(env: &Env) -> FareCfg {
    env.storage().instance().get(&DataKey::Cfg).unwrap_or_else(|| fail(env, Error::InvalidCfg))
}

fn validate_cfg(env: &Env, cfg: &FareCfg) {
    if cfg.daily_cap <= 0 || cfg.bus_fare <= 0 || cfg.train_fare <= 0 || cfg.discount_bps > 10_000 {
        fail(env, Error::InvalidCfg);
    }
}

fn read_bal(env: &Env, card: u64) -> i128 {
    let key = DataKey::Bal(card);
    let value = env.storage().persistent().get(&key).unwrap_or(0);
    if env.storage().persistent().has(&key) {
        env.storage().persistent().extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    value
}

fn write_bal(env: &Env, card: u64, amount: i128) {
    let key = DataKey::Bal(card);
    env.storage().persistent().set(&key, &amount);
    env.storage().persistent().extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
}

fn day_of(env: &Env) -> u64 {
    env.ledger().timestamp() / DAY_SECONDS
}

fn read_spent(env: &Env, card: u64) -> i128 {
    let key = DataKey::Spent(card, day_of(env));
    let value = env.storage().persistent().get(&key).unwrap_or(0);
    if env.storage().persistent().has(&key) {
        env.storage().persistent().extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    value
}

fn write_spent(env: &Env, card: u64, amount: i128) {
    let key = DataKey::Spent(card, day_of(env));
    env.storage().persistent().set(&key, &amount);
    env.storage().persistent().extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
}

fn blocked(env: &Env, card: u64) -> bool {
    let key = DataKey::Blocked(card);
    let value = env.storage().persistent().get(&key).unwrap_or(false);
    if env.storage().persistent().has(&key) {
        env.storage().persistent().extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    value
}

fn require_open_card(env: &Env, card: u64) {
    if blocked(env, card) {
        fail(env, Error::CardBlocked);
    }
}

fn train_discounted(env: &Env, card: u64, window_secs: u64) -> bool {
    let now = env.ledger().timestamp();
    match env.storage().temporary().get::<_, u64>(&DataKey::LastBus(card)) {
        Some(then) if now >= then && now - then <= window_secs => true,
        _ => false,
    }
}

fn quote_fare(env: &Env, card: u64, mode: u32) -> (i128, bool) {
    let cfg = cfg_of(env);
    match mode {
        MODE_BUS => (cfg.bus_fare, false),
        MODE_TRAIN => {
            let discounted = train_discounted(env, card, cfg.window_secs);
            if !discounted {
                return (cfg.train_fare, false);
            }
            let keep = BPS_SCALE
                .checked_sub(i128::from(cfg.discount_bps))
                .unwrap_or_else(|| fail(env, Error::Overflow));
            let fare = cfg
                .train_fare
                .checked_mul(keep)
                .and_then(|value| value.checked_div(BPS_SCALE))
                .unwrap_or_else(|| fail(env, Error::Overflow));
            (fare, true)
        }
        _ => fail(env, Error::UnknownMode),
    }
}

fn cap_charge(env: &Env, card: u64, fare: i128) -> i128 {
    if fare <= 0 {
        fail(env, Error::InvalidAmount);
    }
    let spent = read_spent(env, card);
    let cap = cfg_of(env).daily_cap;
    if spent >= cap {
        fail(env, Error::CapReached);
    }
    let room = cap.checked_sub(spent).unwrap_or_else(|| fail(env, Error::Overflow));
    if fare < room {
        fare
    } else {
        room
    }
}

fn note_bus(env: &Env, card: u64) {
    let key = DataKey::LastBus(card);
    env.storage().temporary().set(&key, &env.ledger().timestamp());
    env.storage().temporary().extend_ttl(&key, TEMP_THRESHOLD, TEMP_BUMP);
}

fn debit_card(env: &Env, card: u64, amount: i128) {
    let balance = read_bal(env, card);
    if balance < amount {
        fail(env, Error::InsufficientBalance);
    }
    let next_bal = balance.checked_sub(amount).unwrap_or_else(|| fail(env, Error::Overflow));
    let next_spent = read_spent(env, card).checked_add(amount).unwrap_or_else(|| fail(env, Error::Overflow));
    write_bal(env, card, next_bal);
    write_spent(env, card, next_spent);
}

fn push_to_settlement(env: &Env, operator: &Address, amount: i128) {
    let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
    let settlement: Address = env.storage().instance().get(&DataKey::Settlement).unwrap();
    let token = TokenClient::new(env, &sac);
    let dest = MuxedAddress::from(settlement.clone());
    token.transfer(&env.current_contract_address(), &dest, &amount);
    SettlementInvoke::new(env, &settlement).record_operator_accrual(&env.current_contract_address(), operator, &amount);
}

fn transfer_to_settlement(env: &Env, amount: i128) {
    let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
    let settlement: Address = env.storage().instance().get(&DataKey::Settlement).unwrap();
    let token = TokenClient::new(env, &sac);
    let dest = MuxedAddress::from(settlement);
    token.transfer(&env.current_contract_address(), &dest, &amount);
}

#[contractimpl]
impl FareEngine {
    pub fn __constructor(env: Env, admin: Address, kghs_sac: Address, settlement_contract: Address, cfg: FareCfg) {
        validate_cfg(&env, &cfg);
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Sac, &kghs_sac);
        env.storage().instance().set(&DataKey::Settlement, &settlement_contract);
        env.storage().instance().set(&DataKey::Cfg, &cfg);
        bump_instance(&env);
    }

    pub fn set_cfg(env: Env, admin: Address, cfg: FareCfg) {
        require_admin(&env, &admin);
        validate_cfg(&env, &cfg);
        bump_instance(&env);
        env.storage().instance().set(&DataKey::Cfg, &cfg);
    }

    /// Link the only contract allowed to call `debit_for_taxi`.
    pub fn set_taxi_tariff(env: Env, admin: Address, taxi_tariff: Address) {
        require_admin(&env, &admin);
        bump_instance(&env);
        env.storage().instance().set(&DataKey::Taxi, &taxi_tariff);
    }

    pub fn register_validator(env: Env, admin: Address, validator: Address, operator: Address, active: bool) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let key = DataKey::Validator(validator);
        env.storage().persistent().set(
            &key,
            &ValidatorReg {
                operator,
                active,
            },
        );
        env.storage().persistent().extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    pub fn set_card_blocked(env: Env, admin: Address, card: u64, blocked: bool) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let key = DataKey::Blocked(card);
        env.storage().persistent().set(&key, &blocked);
        env.storage().persistent().extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    pub fn top_up(env: Env, admin_or_relayer: Address, card: u64, amount: i128) {
        admin_or_relayer.require_auth();
        bump_instance(&env);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
        let token = TokenClient::new(&env, &sac);
        let dest = MuxedAddress::from(env.current_contract_address());
        token.transfer(&admin_or_relayer, &dest, &amount);
        let next = read_bal(&env, card).checked_add(amount).unwrap_or_else(|| fail(&env, Error::Overflow));
        write_bal(&env, card, next);
        TopUp {
            card,
            payer: admin_or_relayer,
            amount,
        }
        .publish(&env);
    }

    pub fn tap(env: Env, validator: Address, card: u64, mode: u32, km: u32) -> i128 {
        validator.require_auth();
        bump_instance(&env);
        let reg: ValidatorReg = env
            .storage()
            .persistent()
            .get(&DataKey::Validator(validator.clone()))
            .unwrap_or_else(|| fail(&env, Error::NotRegistered));
        if !reg.active {
            fail(&env, Error::InactiveValidator);
        }
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Validator(validator.clone()), PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        require_open_card(&env, card);
        let (fare, discounted) = quote_fare(&env, card, mode);
        let charged = cap_charge(&env, card, fare);
        let balance = read_bal(&env, card);
        if balance < charged {
            fail(&env, Error::InsufficientBalance);
        }
        debit_card(&env, card, charged);
        if mode == MODE_BUS {
            note_bus(&env, card);
        }
        push_to_settlement(&env, &reg.operator, charged);
        Tap {
            card,
            mode,
            km,
            charged,
            discounted,
        }
        .publish(&env);
        charged
    }

    pub fn debit_for_taxi(env: Env, caller_contract: Address, card: u64, amount: i128) {
        caller_contract.require_auth();
        bump_instance(&env);
        let taxi: Address = env.storage().instance().get(&DataKey::Taxi).unwrap_or_else(|| fail(&env, Error::Unauthorized));
        if caller_contract != taxi {
            fail(&env, Error::Unauthorized);
        }
        require_open_card(&env, card);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        let spent = read_spent(&env, card);
        let cap = cfg_of(&env).daily_cap;
        let room = cap.checked_sub(spent).unwrap_or_else(|| fail(&env, Error::Overflow));
        if spent >= cap || amount > room {
            fail(&env, Error::CapReached);
        }
        let balance = read_bal(&env, card);
        if balance < amount {
            fail(&env, Error::InsufficientBalance);
        }
        debit_card(&env, card, amount);
        transfer_to_settlement(&env, amount);
    }

    pub fn balance(env: Env, card: u64) -> i128 {
        bump_instance(&env);
        read_bal(&env, card)
    }
}

#[cfg(test)]
mod test;
