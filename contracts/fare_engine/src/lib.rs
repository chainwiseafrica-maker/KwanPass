#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token::TokenClient, Address, BytesN, Env, MuxedAddress, Vec,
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
/// How long a new `TapSeen` key lives. Six ledger-days at the 5s assumption
/// in `DAY_IN_LEDGERS`. A read does not extend it. Shorter than the 7-day
/// instance TTL. After the window the same `client_seq` can charge again.
/// `PayRef` is persistent and is not on this clock.
const REPLAY_LEDGERS: u32 = 6 * DAY_IN_LEDGERS;

/// Largest `tap_batch` that stays inside the 400-entry footprint cap.
/// Each new row also reads a legacy persistent `TapSeen`. Thirty-seven
/// distinct bus taps use 391 entries. Thirty-eight use 401 and the host
/// rejects the call. After the persistent fallback is removed, this can
/// return to 40. See the TODO on `tap_was_seen`.
pub const MAX_BATCH: u32 = 37;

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
    BatchTooLarge = 11,
    NotOwner = 12,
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

/// One offline tap. `client_seq` is the validator's monotonic idempotency key.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TapItem {
    pub card: u64,
    pub mode: u32,
    pub km: u32,
    pub client_seq: u64,
}

/// Per-item outcome. A non-Ok status does not revert the rest of the batch.
#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum TapStatus {
    Ok = 0,
    Duplicate = 1,
    Blocked = 2,
    InsufficientBalance = 3,
    CapReached = 4,
    BadMode = 5,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TapResult {
    pub client_seq: u64,
    pub card: u64,
    pub status: TapStatus,
    pub charged: i128,
    pub discounted: bool,
    /// Posted fare before the cap. Zero on a duplicate.
    pub fare: i128,
    /// True when the cap reduced this ride, including a free ride after the cap is full.
    pub capped: bool,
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
    TapSeen(Address, u64),
    Owner(u64),
    PayRef(BytesN<32>),
    /// Scoped operations role (fraud desk). Added at the end so existing keys keep their encoding.
    Ops(Address),
    /// Where ops may send this card's balance. The owner writes it, and only while the card is open.
    Recovery(u64),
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
    /// Amount actually taken from the card.
    pub charged: i128,
    pub discounted: bool,
    /// Posted fare before the cap.
    pub fare: i128,
    /// The cap reduced this ride. `charged` is 0 once the cap is already full.
    pub capped: bool,
}

/// One event for the whole batch. Each charged tap also emits `Tap`.
#[contractevent]
pub struct TapBatch {
    #[topic]
    pub validator: Address,
    pub count: u32,
    pub accepted: u32,
    pub charged: i128,
}

/// A card was bound to a self-custody owner (passkey smart wallet C... or G...).
#[contractevent]
pub struct CardBound {
    #[topic]
    pub card: u64,
    pub owner: Address,
}

/// The card owner moved stored value out of the pool (refund / cash-out leg).
#[contractevent]
pub struct CardWithdraw {
    #[topic]
    pub card: u64,
    pub to: Address,
    pub amount: i128,
}

/// Ops or admin moved the whole balance to the recovery address stored before the block.
/// The caller does not choose `to`.
#[contractevent]
pub struct CardRefund {
    #[topic]
    pub card: u64,
    pub to: Address,
    pub by: Address,
    pub amount: i128,
}

/// The admin granted or removed the scoped operations role.
#[contractevent]
pub struct OpsRoleSet {
    #[topic]
    pub who: Address,
    pub enabled: bool,
}

/// An operations-role holder blocked or unblocked a card.
#[contractevent]
pub struct OpsCardBlock {
    #[topic]
    pub card: u64,
    pub by: Address,
    pub blocked: bool,
}

/// An operations-role holder switched a registered validator on or off.
#[contractevent]
pub struct OpsValidatorActive {
    #[topic]
    pub validator: Address,
    pub by: Address,
    pub active: bool,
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
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
}

/// The scoped operations role: block or unblock cards, switch an already
/// registered validator on or off, and refund a card to its pre-bound recovery
/// address. It cannot change fares, register a new validator, bind a card,
/// choose a refund destination, or upgrade the contract.
fn require_ops(env: &Env, ops: &Address) {
    ops.require_auth();
    let key = DataKey::Ops(ops.clone());
    if !env
        .storage()
        .persistent()
        .get::<_, bool>(&key)
        .unwrap_or(false)
    {
        fail(env, Error::Unauthorized);
    }
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
}

fn require_admin(env: &Env, admin: &Address) {
    admin.require_auth();
    let stored: Address = env
        .storage()
        .instance()
        .get(&DataKey::Admin)
        .unwrap_or_else(|| fail(env, Error::Unauthorized));
    if admin != &stored {
        fail(env, Error::Unauthorized);
    }
}

/// Ops or the stored admin. One signature. `ops_refund` uses this so the
/// caller cannot pass a destination.
fn require_ops_or_admin(env: &Env, caller: &Address) {
    caller.require_auth();
    let admin: Address = env
        .storage()
        .instance()
        .get(&DataKey::Admin)
        .unwrap_or_else(|| fail(env, Error::Unauthorized));
    if caller == &admin {
        return;
    }
    let key = DataKey::Ops(caller.clone());
    if env
        .storage()
        .persistent()
        .get::<_, bool>(&key)
        .unwrap_or(false)
    {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        return;
    }
    fail(env, Error::Unauthorized);
}

fn cfg_of(env: &Env) -> FareCfg {
    env.storage()
        .instance()
        .get(&DataKey::Cfg)
        .unwrap_or_else(|| fail(env, Error::InvalidCfg))
}

fn validate_cfg(env: &Env, cfg: &FareCfg) {
    if cfg.daily_cap <= 0 || cfg.bus_fare <= 0 || cfg.train_fare <= 0 || cfg.discount_bps >= 10_000
    {
        fail(env, Error::InvalidCfg);
    }
}

fn read_bal(env: &Env, card: u64) -> i128 {
    let key = DataKey::Bal(card);
    let value = env.storage().persistent().get(&key).unwrap_or(0);
    if env.storage().persistent().has(&key) {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    value
}

fn write_bal(env: &Env, card: u64, amount: i128) {
    let key = DataKey::Bal(card);
    env.storage().persistent().set(&key, &amount);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
}

fn day_of(env: &Env) -> u64 {
    env.ledger().timestamp() / DAY_SECONDS
}

fn read_spent(env: &Env, card: u64) -> i128 {
    let key = DataKey::Spent(card, day_of(env));
    let value = env.storage().persistent().get(&key).unwrap_or(0);
    if env.storage().persistent().has(&key) {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    value
}

fn write_spent(env: &Env, card: u64, amount: i128) {
    let key = DataKey::Spent(card, day_of(env));
    env.storage().persistent().set(&key, &amount);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
}

fn blocked(env: &Env, card: u64) -> bool {
    let key = DataKey::Blocked(card);
    let value = env.storage().persistent().get(&key).unwrap_or(false);
    if env.storage().persistent().has(&key) {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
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
    match env
        .storage()
        .temporary()
        .get::<_, u64>(&DataKey::LastBus(card))
    {
        Some(then) if now >= then && now - then <= window_secs => true,
        _ => false,
    }
}

fn status_error(status: TapStatus) -> Error {
    match status {
        TapStatus::Blocked => Error::CardBlocked,
        TapStatus::InsufficientBalance => Error::InsufficientBalance,
        TapStatus::CapReached => Error::CapReached,
        TapStatus::BadMode => Error::UnknownMode,
        TapStatus::Ok | TapStatus::Duplicate => Error::Overflow,
    }
}

struct Priced {
    charged: i128,
    discounted: bool,
    fare: i128,
    capped: bool,
}

/// Debit one bus or train tap, or return a soft status. Ledger time only.
/// The tap that reaches the cap charges `min(fare, cap - spent)`. Every later
/// tap in that window charges 0 and succeeds with `capped`. It does not raise
/// `Error::CapReached`.
fn charge_tap(env: &Env, card: u64, mode: u32) -> Result<Priced, TapStatus> {
    if blocked(env, card) {
        return Err(TapStatus::Blocked);
    }
    let cfg = cfg_of(env);
    let (fare, discounted) = match mode {
        MODE_BUS => (cfg.bus_fare, false),
        MODE_TRAIN => {
            if train_discounted(env, card, cfg.window_secs) {
                let keep = BPS_SCALE
                    .checked_sub(i128::from(cfg.discount_bps))
                    .unwrap_or_else(|| fail(env, Error::Overflow));
                let fare = cfg
                    .train_fare
                    .checked_mul(keep)
                    .and_then(|value| value.checked_div(BPS_SCALE))
                    .unwrap_or_else(|| fail(env, Error::Overflow));
                (fare, true)
            } else {
                (cfg.train_fare, false)
            }
        }
        _ => return Err(TapStatus::BadMode),
    };
    if fare <= 0 {
        fail(env, Error::InvalidAmount);
    }
    let spent = read_spent(env, card);
    if spent >= cfg.daily_cap {
        return Ok(Priced {
            charged: 0,
            discounted,
            fare,
            capped: true,
        });
    }
    let room = cfg
        .daily_cap
        .checked_sub(spent)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    let charged = if fare < room { fare } else { room };
    let capped = charged < fare;
    if charged == 0 {
        return Ok(Priced {
            charged: 0,
            discounted,
            fare,
            capped: true,
        });
    }
    let balance = read_bal(env, card);
    if balance < charged {
        return Err(TapStatus::InsufficientBalance);
    }
    debit_card(env, card, charged);
    if mode == MODE_BUS {
        note_bus(env, card);
    }
    Ok(Priced {
        charged,
        discounted,
        fare,
        capped,
    })
}

fn publish_tap(env: &Env, card: u64, mode: u32, km: u32, priced: &Priced) {
    Tap {
        card,
        mode,
        km,
        charged: priced.charged,
        discounted: priced.discounted,
        fare: priced.fare,
        capped: priced.capped,
    }
    .publish(env);
}

fn active_validator(env: &Env, validator: &Address) -> ValidatorReg {
    let key = DataKey::Validator(validator.clone());
    let reg: ValidatorReg = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| fail(env, Error::NotRegistered));
    if !reg.active {
        fail(env, Error::InactiveValidator);
    }
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    reg
}

fn tap_was_seen(env: &Env, validator: &Address, seq: u64) -> bool {
    let key = DataKey::TapSeen(validator.clone(), seq);
    // A read must not extend the TTL. Doing so lets one retry keep the key forever.
    // TODO(after 2026-12-07): remove the persistent fallback in a later upgrade.
    // Keys written before this change are persistent. `has` does not bump them.
    env.storage().temporary().has(&key) || env.storage().persistent().has(&key)
}

fn remember_tap(env: &Env, validator: &Address, seq: u64) {
    let key = DataKey::TapSeen(validator.clone(), seq);
    env.storage().temporary().set(&key, &true);
    env.storage()
        .temporary()
        .extend_ttl(&key, REPLAY_LEDGERS, REPLAY_LEDGERS);
}

fn note_bus(env: &Env, card: u64) {
    let key = DataKey::LastBus(card);
    env.storage()
        .temporary()
        .set(&key, &env.ledger().timestamp());
    env.storage()
        .temporary()
        .extend_ttl(&key, TEMP_THRESHOLD, TEMP_BUMP);
}

fn take_balance(env: &Env, card: u64, amount: i128) {
    let balance = read_bal(env, card);
    if balance < amount {
        fail(env, Error::InsufficientBalance);
    }
    let next_bal = balance
        .checked_sub(amount)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    write_bal(env, card, next_bal);
}

/// Bus and train taps reduce the card balance and today's cap spend.
fn debit_card(env: &Env, card: u64, amount: i128) {
    take_balance(env, card, amount);
    let next_spent = read_spent(env, card)
        .checked_add(amount)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    write_spent(env, card, next_spent);
}

fn push_to_settlement(env: &Env, operator: &Address, amount: i128) {
    let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
    let settlement: Address = env.storage().instance().get(&DataKey::Settlement).unwrap();
    let token = TokenClient::new(env, &sac);
    let dest = MuxedAddress::from(settlement.clone());
    token.transfer(&env.current_contract_address(), &dest, &amount);
    SettlementInvoke::new(env, &settlement).record_operator_accrual(
        &env.current_contract_address(),
        operator,
        &amount,
    );
}

fn transfer_to_settlement(env: &Env, amount: i128) {
    let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
    let settlement: Address = env.storage().instance().get(&DataKey::Settlement).unwrap();
    let token = TokenClient::new(env, &sac);
    let dest = MuxedAddress::from(settlement);
    token.transfer(&env.current_contract_address(), &dest, &amount);
}

fn owner_of_card(env: &Env, card: u64) -> Option<Address> {
    let key = DataKey::Owner(card);
    let owner: Option<Address> = env.storage().persistent().get(&key);
    if owner.is_some() {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    owner
}

fn require_owner(env: &Env, owner: &Address, card: u64) {
    owner.require_auth();
    match owner_of_card(env, card) {
        Some(stored) if &stored == owner => {}
        _ => fail(env, Error::NotOwner),
    }
}

fn recovery_of(env: &Env, card: u64) -> Option<Address> {
    let key = DataKey::Recovery(card);
    let recovery: Option<Address> = env.storage().persistent().get(&key);
    if recovery.is_some() {
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }
    recovery
}

fn credit_card(env: &Env, payer: &Address, card: u64, amount: i128) {
    if amount <= 0 {
        fail(env, Error::InvalidAmount);
    }
    let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
    let token = TokenClient::new(env, &sac);
    let dest = MuxedAddress::from(env.current_contract_address());
    token.transfer(payer, &dest, &amount);
    let next = read_bal(env, card)
        .checked_add(amount)
        .unwrap_or_else(|| fail(env, Error::Overflow));
    write_bal(env, card, next);
    TopUp {
        card,
        payer: payer.clone(),
        amount,
    }
    .publish(env);
}

#[contractimpl]
impl FareEngine {
    pub fn __constructor(
        env: Env,
        admin: Address,
        kghs_sac: Address,
        settlement_contract: Address,
        cfg: FareCfg,
    ) {
        validate_cfg(&env, &cfg);
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Sac, &kghs_sac);
        env.storage()
            .instance()
            .set(&DataKey::Settlement, &settlement_contract);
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

    pub fn register_validator(
        env: Env,
        admin: Address,
        validator: Address,
        operator: Address,
        active: bool,
    ) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let key = DataKey::Validator(validator);
        env.storage()
            .persistent()
            .set(&key, &ValidatorReg { operator, active });
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    pub fn set_card_blocked(env: Env, admin: Address, card: u64, blocked: bool) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let key = DataKey::Blocked(card);
        env.storage().persistent().set(&key, &blocked);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    /// Grant or remove the scoped operations role (for example a passkey
    /// smart account used by the fraud desk). Admin only.
    pub fn set_ops(env: Env, admin: Address, who: Address, enabled: bool) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let key = DataKey::Ops(who.clone());
        if enabled {
            env.storage().persistent().set(&key, &true);
            env.storage()
                .persistent()
                .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        } else {
            env.storage().persistent().remove(&key);
        }
        OpsRoleSet { who, enabled }.publish(&env);
    }

    pub fn is_ops(env: Env, who: Address) -> bool {
        env.storage()
            .persistent()
            .get::<_, bool>(&DataKey::Ops(who))
            .unwrap_or(false)
    }

    /// Fraud desk: block a reported card, or unblock it after the holder is
    /// verified (an owner freeze can only be lifted here or by the admin).
    pub fn ops_set_card_blocked(env: Env, ops: Address, card: u64, blocked: bool) {
        require_ops(&env, &ops);
        bump_instance(&env);
        let key = DataKey::Blocked(card);
        env.storage().persistent().set(&key, &blocked);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        OpsCardBlock {
            card,
            by: ops,
            blocked,
        }
        .publish(&env);
    }

    /// Switch an already registered validator on or off (a stolen phone).
    /// The operator it pays stays as the admin registered it.
    pub fn ops_set_validator_active(env: Env, ops: Address, validator: Address, active: bool) {
        require_ops(&env, &ops);
        bump_instance(&env);
        let key = DataKey::Validator(validator.clone());
        let mut reg: ValidatorReg = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| fail(&env, Error::NotRegistered));
        reg.active = active;
        env.storage().persistent().set(&key, &reg);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        OpsValidatorActive {
            validator,
            by: ops,
            active,
        }
        .publish(&env);
    }

    /// Idempotent top-up. `payment_ref` is sha256 of the PSP / anchor / agent
    /// receipt id. Every ref is backed by a real transfer, so the key stays
    /// persistent: a temporary key would let the same ref credit again after
    /// `REPLAY_LEDGERS`. A second call moves nothing and returns false. A read
    /// does not extend the TTL.
    pub fn top_up_ref(
        env: Env,
        payer: Address,
        card: u64,
        amount: i128,
        payment_ref: BytesN<32>,
    ) -> bool {
        payer.require_auth();
        bump_instance(&env);
        let key = DataKey::PayRef(payment_ref);
        if env.storage().persistent().has(&key) {
            return false;
        }
        credit_card(&env, &payer, card, amount);
        env.storage().persistent().set(&key, &card);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        true
    }

    /// Bind a card to its holder's own wallet (Smart Account Kit passkey
    /// wallet or any G... account). Admin only, so a stolen card number cannot
    /// be claimed; rebinding is the recovery path for a lost phone.
    pub fn bind_card(env: Env, admin: Address, card: u64, owner: Address) {
        require_admin(&env, &admin);
        bump_instance(&env);
        let key = DataKey::Owner(card);
        env.storage().persistent().set(&key, &owner);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        CardBound { card, owner }.publish(&env);
    }

    pub fn owner_of(env: Env, card: u64) -> Option<Address> {
        bump_instance(&env);
        owner_of_card(&env, card)
    }

    /// The holder can freeze a lost card from their phone. Only the admin
    /// unblocks (`set_card_blocked`), so a thief with the phone cannot undo an
    /// operator fraud block.
    pub fn owner_block_card(env: Env, owner: Address, card: u64) {
        require_owner(&env, &owner, card);
        bump_instance(&env);
        let key = DataKey::Blocked(card);
        env.storage().persistent().set(&key, &true);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    /// The holder moves stored value back to a wallet (refund, or the first
    /// leg of a SEP-24 cash-out). A blocked card is refused: ops refunds the
    /// whole balance to the recovery address stored before the block.
    pub fn owner_withdraw(env: Env, owner: Address, card: u64, to: Address, amount: i128) {
        require_owner(&env, &owner, card);
        bump_instance(&env);
        if blocked(&env, card) {
            fail(&env, Error::CardBlocked);
        }
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        take_balance(&env, card, amount);
        let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
        TokenClient::new(&env, &sac).transfer(
            &env.current_contract_address(),
            &MuxedAddress::from(to.clone()),
            &amount,
        );
        CardWithdraw { card, to, amount }.publish(&env);
    }

    /// The owner names the only address ops may refund this card to.
    /// Rejected while the card is blocked, so a stolen passkey cannot retarget a freeze.
    pub fn owner_set_recovery(env: Env, owner: Address, card: u64, recovery: Address) {
        require_owner(&env, &owner, card);
        bump_instance(&env);
        if blocked(&env, card) {
            fail(&env, Error::CardBlocked);
        }
        let key = DataKey::Recovery(card);
        env.storage().persistent().set(&key, &recovery);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    /// Send the card's whole balance to the recovery address the owner stored
    /// before the block. Ops or admin. No destination argument. A missing
    /// recovery address is `NotRegistered` (code 9, the same code as an unknown
    /// validator). A zero balance, including a second call, is `InvalidAmount`.
    pub fn ops_refund(env: Env, caller: Address, card: u64) {
        require_ops_or_admin(&env, &caller);
        bump_instance(&env);
        let to = recovery_of(&env, card).unwrap_or_else(|| fail(&env, Error::NotRegistered));
        let amount = read_bal(&env, card);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        take_balance(&env, card, amount);
        let sac: Address = env.storage().instance().get(&DataKey::Sac).unwrap();
        TokenClient::new(&env, &sac).transfer(
            &env.current_contract_address(),
            MuxedAddress::from(to.clone()),
            &amount,
        );
        CardRefund {
            card,
            to,
            by: caller,
            amount,
        }
        .publish(&env);
    }

    /// One online tap with the validator's idempotency key. A lost HTTP
    /// response followed by a retry returns `Duplicate` and charges nothing.
    /// A failed tap reverts, so its `client_seq` is not burned.
    pub fn tap_seq(
        env: Env,
        validator: Address,
        card: u64,
        mode: u32,
        km: u32,
        client_seq: u64,
    ) -> TapResult {
        validator.require_auth();
        bump_instance(&env);
        let reg = active_validator(&env, &validator);
        if tap_was_seen(&env, &validator, client_seq) {
            return TapResult {
                client_seq,
                card,
                status: TapStatus::Duplicate,
                charged: 0,
                discounted: false,
                fare: 0,
                capped: false,
            };
        }
        let priced = match charge_tap(&env, card, mode) {
            Ok(priced) => priced,
            Err(status) => fail(&env, status_error(status)),
        };
        remember_tap(&env, &validator, client_seq);
        if priced.charged > 0 {
            push_to_settlement(&env, &reg.operator, priced.charged);
        }
        publish_tap(&env, card, mode, km, &priced);
        TapResult {
            client_seq,
            card,
            status: TapStatus::Ok,
            charged: priced.charged,
            discounted: priced.discounted,
            fare: priced.fare,
            capped: priced.capped,
        }
    }

    pub fn upgrade(env: Env, admin: Address, new_wasm_hash: BytesN<32>) {
        require_admin(&env, &admin);
        env.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(new_wasm_hash));
    }

    /// Settle many offline taps. One bad row returns a status and does not
    /// revert the others. Already-seen `client_seq` values are not charged again.
    /// The operator accrual is the sum of the charged rows, written once.
    pub fn tap_batch(env: Env, validator: Address, taps: Vec<TapItem>) -> Vec<TapResult> {
        validator.require_auth();
        bump_instance(&env);
        let reg = active_validator(&env, &validator);
        if taps.len() > MAX_BATCH {
            fail(&env, Error::BatchTooLarge);
        }
        let mut total: i128 = 0;
        let mut accepted: u32 = 0;
        let mut results: Vec<TapResult> = Vec::new(&env);
        for tap in taps.iter() {
            if tap_was_seen(&env, &validator, tap.client_seq) {
                results.push_back(TapResult {
                    client_seq: tap.client_seq,
                    card: tap.card,
                    status: TapStatus::Duplicate,
                    charged: 0,
                    discounted: false,
                    fare: 0,
                    capped: false,
                });
                continue;
            }
            remember_tap(&env, &validator, tap.client_seq);
            match charge_tap(&env, tap.card, tap.mode) {
                Ok(priced) => {
                    total = total
                        .checked_add(priced.charged)
                        .unwrap_or_else(|| fail(&env, Error::Overflow));
                    if priced.charged > 0 {
                        accepted = accepted
                            .checked_add(1)
                            .unwrap_or_else(|| fail(&env, Error::Overflow));
                    }
                    publish_tap(&env, tap.card, tap.mode, tap.km, &priced);
                    results.push_back(TapResult {
                        client_seq: tap.client_seq,
                        card: tap.card,
                        status: TapStatus::Ok,
                        charged: priced.charged,
                        discounted: priced.discounted,
                        fare: priced.fare,
                        capped: priced.capped,
                    });
                }
                Err(status) => results.push_back(TapResult {
                    client_seq: tap.client_seq,
                    card: tap.card,
                    status,
                    charged: 0,
                    discounted: false,
                    fare: 0,
                    capped: false,
                }),
            }
        }
        if total > 0 {
            push_to_settlement(&env, &reg.operator, total);
        }
        TapBatch {
            validator,
            count: taps.len(),
            accepted,
            charged: total,
        }
        .publish(&env);
        results
    }

    pub fn cfg(env: Env) -> FareCfg {
        bump_instance(&env);
        cfg_of(&env)
    }

    pub fn card_blocked(env: Env, card: u64) -> bool {
        bump_instance(&env);
        blocked(&env, card)
    }

    pub fn spent_today(env: Env, card: u64) -> i128 {
        bump_instance(&env);
        read_spent(&env, card)
    }

    pub fn last_bus(env: Env, card: u64) -> u64 {
        bump_instance(&env);
        env.storage()
            .temporary()
            .get(&DataKey::LastBus(card))
            .unwrap_or(0)
    }

    pub fn validator(env: Env, validator: Address) -> ValidatorReg {
        bump_instance(&env);
        let key = DataKey::Validator(validator);
        let reg: ValidatorReg = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| fail(&env, Error::NotRegistered));
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
        reg
    }

    pub fn max_batch(_env: Env) -> u32 {
        MAX_BATCH
    }

    pub fn debit_for_taxi(env: Env, caller_contract: Address, card: u64, amount: i128) {
        caller_contract.require_auth();
        bump_instance(&env);
        let taxi: Address = env
            .storage()
            .instance()
            .get(&DataKey::Taxi)
            .unwrap_or_else(|| fail(&env, Error::Unauthorized));
        if caller_contract != taxi {
            fail(&env, Error::Unauthorized);
        }
        require_open_card(&env, card);
        if amount <= 0 {
            fail(&env, Error::InvalidAmount);
        }
        // Taxi fares are not part of the bus and train daily cap.
        take_balance(&env, card, amount);
        transfer_to_settlement(&env, amount);
    }

    pub fn balance(env: Env, card: u64) -> i128 {
        bump_instance(&env);
        read_bal(&env, card)
    }
}

#[cfg(test)]
mod test;
