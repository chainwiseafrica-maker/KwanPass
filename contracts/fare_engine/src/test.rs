#![cfg(test)]

extern crate std;

use super::*;
use settlement::test_token::{TestToken, TestTokenClient};
use settlement::{Settlement, SettlementClient};
use std::sync::atomic::{AtomicU64, Ordering};

use soroban_sdk::{
    testutils::{
        storage::{Persistent, Temporary},
        Address as _, Events, Ledger,
    },
    token::TokenClient,
    Address, BytesN, Env, Event, InvokeError,
};

fn assert_contract_err<T: core::fmt::Debug, E: core::fmt::Debug>(
    res: Result<Result<T, E>, Result<soroban_sdk::Error, InvokeError>>,
    want: Error,
) {
    match res {
        Err(Ok(err)) => assert_eq!(Error::try_from(err).expect("contract error"), want),
        Err(Err(err)) => assert_eq!(Error::try_from(err).expect("invoke error"), want),
        Ok(other) => panic!("expected contract error, got {other:?}"),
    }
}

const DAY_START: u64 = 1_700_006_400;

struct World<'a> {
    env: &'a Env,
    fare: FareEngineClient<'a>,
    settle: SettlementClient<'a>,
    admin: Address,
    payer: Address,
    validator: Address,
    operator: Address,
    union_addr: Address,
    platform: Address,
    stranger: Address,
}

fn world(env: &Env) -> World<'_> {
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START;
    });
    let admin = Address::generate(env);
    let payer = Address::generate(env);
    let validator = Address::generate(env);
    let operator = Address::generate(env);
    let stranger = Address::generate(env);
    let platform = Address::generate(env);
    let union_addr = Address::generate(env);
    let taxi = Address::generate(env);
    let token_id = env.register(TestToken, (admin.clone(),));
    let settle_id = env.register(
        Settlement,
        (admin.clone(), token_id.clone(), platform.clone()),
    );
    let fare_id = env.register(
        FareEngine,
        (
            admin.clone(),
            token_id.clone(),
            settle_id.clone(),
            FareCfg::defaults(),
        ),
    );
    let fare = FareEngineClient::new(env, &fare_id);
    let settle = SettlementClient::new(env, &settle_id);
    settle.set_callers(&admin, &fare_id, &taxi);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi);
    fare.register_validator(&admin, &validator, &operator, &true);
    TestTokenClient::new(env, &token_id).mint(&payer, &10_000_000_000_i128);
    let _ = TokenClient::new(env, &token_id);
    World {
        env,
        fare,
        settle,
        admin,
        payer,
        validator,
        operator,
        union_addr,
        platform,
        stranger,
    }
}

fn owed(world: &World) -> i128 {
    world.settle.pending(&world.operator)
        + world.settle.pending(&world.union_addr)
        + world.settle.pending(&world.platform)
}

fn taps_of(env: &Env, items: &[TapItem]) -> soroban_sdk::Vec<TapItem> {
    let mut taps = soroban_sdk::Vec::new(env);
    for item in items {
        taps.push_back(item.clone());
    }
    taps
}

fn row(card: u64, mode: u32, km: u32, client_seq: u64) -> TapItem {
    TapItem {
        card,
        mode,
        km,
        client_seq,
    }
}

static SEQ: AtomicU64 = AtomicU64::new(1);

fn next_seq() -> u64 {
    SEQ.fetch_add(1, Ordering::Relaxed)
}

fn payment_ref(env: &Env, n: u64) -> BytesN<32> {
    let mut bytes = [0u8; 32];
    bytes[24..32].copy_from_slice(&n.to_be_bytes());
    BytesN::from_array(env, &bytes)
}

fn fund(world: &World, card: u64, amount: i128) {
    let reference = payment_ref(world.env, next_seq());
    assert!(world
        .fare
        .top_up_ref(&world.payer, &card, &amount, &reference));
}

fn ride(world: &World, validator: &Address, card: u64, mode: u32, km: u32) -> i128 {
    world
        .fare
        .tap_seq(validator, &card, &mode, &km, &next_seq())
        .charged
}

macro_rules! try_ride {
    ($world:expr, $validator:expr, $card:expr, $mode:expr, $km:expr) => {
        $world
            .fare
            .try_tap_seq($validator, &$card, &$mode, &$km, &next_seq())
    };
}

#[test]
fn daily_cap_hit_exactly_then_exceeded() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 100_000_000;
    cfg.bus_fare = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 1, 200_000_000);
    assert_eq!(ride(&world, &world.validator, 1, MODE_BUS, 0), 50_000_000);
    assert_eq!(ride(&world, &world.validator, 1, MODE_BUS, 0), 50_000_000);
    assert_eq!(world.fare.balance(&1), 100_000_000);
    assert_eq!(ride(&world, &world.validator, 1, MODE_BUS, 0), 0);
    assert_eq!(world.fare.balance(&1), 100_000_000);
    assert_eq!(world.fare.spent_today(&1), 100_000_000);
}

#[test]
fn daily_cap_partial_then_rejected() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 80_000_000;
    cfg.bus_fare = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 2, 200_000_000);
    assert_eq!(ride(&world, &world.validator, 2, MODE_BUS, 4), 50_000_000);
    assert_eq!(ride(&world, &world.validator, 2, MODE_BUS, 4), 30_000_000);
    assert_eq!(world.fare.balance(&2), 120_000_000);
    assert!(world.settle.pending(&world.operator) > 0);
    assert_eq!(ride(&world, &world.validator, 2, MODE_BUS, 0), 0);
    assert_eq!(world.fare.balance(&2), 120_000_000);
    assert_eq!(world.fare.spent_today(&2), 80_000_000);
}

/// Cap 8.00, bus fare 5.00. The second tap charges the 3.00 remainder.
/// The next tap charges 0, succeeds, and emits the full fare with a capped flag.
#[test]
fn cap_remainder_charges_the_rest_then_the_next_tap_is_free() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 80_000_000;
    cfg.bus_fare = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 7, 1_000_000_000);
    assert_eq!(ride(&world, &world.validator, 7, MODE_BUS, 0), 50_000_000);
    assert_eq!(ride(&world, &world.validator, 7, MODE_BUS, 0), 30_000_000);
    assert_eq!(world.fare.spent_today(&7), 80_000_000);
    let free = world.fare.tap_seq(&world.validator, &7, &MODE_BUS, &0, &1);
    let emitted = Tap {
        card: 7,
        mode: MODE_BUS,
        km: 0,
        charged: 0,
        discounted: false,
        fare: 50_000_000,
        capped: true,
    }
    .to_xdr(world.env, &world.fare.address);
    let events = world.env.events().all();
    assert!(
        events.events().iter().any(|event| event == &emitted),
        "free tap should emit the full fare, charged 0, and capped"
    );
    assert_eq!(free.status, TapStatus::Ok);
    assert_eq!(free.charged, 0);
    assert!(free.capped);
    assert_eq!(free.fare, 50_000_000);
    assert_eq!(world.fare.balance(&7), 1_000_000_000 - 80_000_000);
    assert_eq!(world.fare.spent_today(&7), 80_000_000);
}

#[test]
fn new_day_resets_the_cap() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 50_000_000;
    cfg.bus_fare = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 3, 200_000_000);
    assert_eq!(ride(&world, &world.validator, 3, MODE_BUS, 0), 50_000_000);
    assert_eq!(ride(&world, &world.validator, 3, MODE_BUS, 0), 0);
    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + 86_400;
    });
    assert_eq!(ride(&world, &world.validator, 3, MODE_BUS, 0), 50_000_000);
    assert_eq!(world.fare.balance(&3), 100_000_000);
}

#[test]
fn train_window_bounds() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 10, 1_000_000_000);
    fund(&world, 11, 1_000_000_000);
    fund(&world, 12, 1_000_000_000);
    assert_eq!(
        ride(&world, &world.validator, 12, MODE_TRAIN, 0),
        80_000_000
    );

    assert_eq!(ride(&world, &world.validator, 10, MODE_BUS, 2), 50_000_000);
    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + 3_600;
    });
    assert_eq!(
        ride(&world, &world.validator, 10, MODE_TRAIN, 2),
        40_000_000
    );

    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START;
    });
    assert_eq!(ride(&world, &world.validator, 11, MODE_BUS, 2), 50_000_000);
    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + 3_601;
    });
    assert_eq!(
        ride(&world, &world.validator, 11, MODE_TRAIN, 2),
        80_000_000
    );
}

#[test]
fn blocked_card_is_rejected() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 20, 100_000_000);
    world.fare.set_card_blocked(&world.admin, &20, &true);
    assert_contract_err(
        try_ride!(&world, &world.validator, 20, MODE_BUS, 0),
        Error::CardBlocked,
    );
    assert_eq!(world.fare.balance(&20), 100_000_000);
    world.fare.set_card_blocked(&world.admin, &20, &false);
    assert_eq!(ride(&world, &world.validator, 20, MODE_BUS, 0), 50_000_000);
}

#[test]
fn unregistered_and_inactive_validators_are_rejected() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 21, 100_000_000);
    assert_contract_err(
        try_ride!(&world, &world.stranger, 21, MODE_BUS, 0),
        Error::NotRegistered,
    );
    world
        .fare
        .register_validator(&world.admin, &world.stranger, &world.operator, &false);
    assert_contract_err(
        try_ride!(&world, &world.stranger, 21, MODE_BUS, 0),
        Error::InactiveValidator,
    );
    assert_eq!(world.fare.balance(&21), 100_000_000);
    world
        .fare
        .register_validator(&world.admin, &world.stranger, &world.operator, &true);
    assert_eq!(ride(&world, &world.stranger, 21, MODE_BUS, 0), 50_000_000);
}

#[test]
fn insufficient_balance_does_not_spend_the_cap() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 50_000_000;
    cfg.bus_fare = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 22, 1);
    assert_contract_err(
        try_ride!(&world, &world.validator, 22, MODE_BUS, 0),
        Error::InsufficientBalance,
    );
    assert_eq!(world.fare.balance(&22), 1);
    fund(&world, 22, 50_000_000);
    assert_eq!(ride(&world, &world.validator, 22, MODE_BUS, 0), 50_000_000);
}

#[test]
fn non_admin_calls_are_rejected() {
    let env = Env::default();
    let world = world(&env);
    let cfg = FareCfg::defaults();
    assert_contract_err(
        world.fare.try_set_cfg(&world.stranger, &cfg),
        Error::Unauthorized,
    );
    assert_contract_err(
        world.fare.try_register_validator(
            &world.stranger,
            &world.validator,
            &world.operator,
            &true,
        ),
        Error::Unauthorized,
    );
    assert_contract_err(
        world.fare.try_set_card_blocked(&world.stranger, &1, &true),
        Error::Unauthorized,
    );
    assert_contract_err(
        world
            .fare
            .try_set_taxi_tariff(&world.stranger, &world.stranger),
        Error::Unauthorized,
    );
}

#[test]
fn tap_requires_validator_auth() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let platform = Address::generate(&env);
    let token_id = env.register(TestToken, (admin.clone(),));
    let settle_id = env.register(Settlement, (admin.clone(), token_id.clone(), platform));
    let fare_id = env.register(
        FareEngine,
        (admin, token_id, settle_id, FareCfg::defaults()),
    );
    let fare = FareEngineClient::new(&env, &fare_id);
    let validator = Address::generate(&env);
    assert!(fare.try_tap_seq(&validator, &1, &MODE_BUS, &0, &1).is_err());
}

#[test]
fn taxi_debit_skips_the_daily_cap() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 50_000_000;
    cfg.bus_fare = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 30, 500_000_000);
    assert_contract_err(
        world.fare.try_debit_for_taxi(&world.stranger, &30, &10),
        Error::Unauthorized,
    );
    assert_eq!(ride(&world, &world.validator, 30, MODE_BUS, 0), 50_000_000);
    assert_eq!(ride(&world, &world.validator, 30, MODE_BUS, 0), 0);

    let taxi = Address::generate(&env);
    world.fare.set_taxi_tariff(&world.admin, &taxi);
    // 3.2 km and 4 minutes of waiting, charged in full after the cap is used up.
    world.fare.debit_for_taxi(&taxi, &30, &216_000_000);
    assert_eq!(
        world.fare.balance(&30),
        500_000_000 - 50_000_000 - 216_000_000
    );
    // The bus cap is unchanged, so later bus and train taps are free.
    assert_eq!(ride(&world, &world.validator, 30, MODE_BUS, 0), 0);
    assert_eq!(ride(&world, &world.validator, 30, MODE_TRAIN, 0), 0);

    world.fare.set_card_blocked(&world.admin, &30, &true);
    assert_contract_err(
        world.fare.try_debit_for_taxi(&taxi, &30, &1),
        Error::CardBlocked,
    );
    assert_eq!(world.fare.balance(&30), 234_000_000);
}

#[test]
fn taxi_debit_rejects_a_short_balance_without_touching_the_cap() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 50_000_000;
    cfg.bus_fare = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 31, 10);
    let taxi = Address::generate(&env);
    world.fare.set_taxi_tariff(&world.admin, &taxi);
    assert_contract_err(
        world.fare.try_debit_for_taxi(&taxi, &31, &11),
        Error::InsufficientBalance,
    );
    assert_eq!(world.fare.balance(&31), 10);
    fund(&world, 31, 50_000_000);
    assert_eq!(ride(&world, &world.validator, 31, MODE_BUS, 0), 50_000_000);
    assert_eq!(ride(&world, &world.validator, 31, MODE_BUS, 0), 0);
    assert_eq!(world.fare.balance(&31), 10);
}

#[test]
fn bus_tap_forwards_the_fare_to_settlement() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 40, 50_000_000);
    assert_eq!(ride(&world, &world.validator, 40, MODE_BUS, 9), 50_000_000);
    assert_eq!(world.fare.balance(&40), 0);
    let operator = world.settle.pending(&world.operator);
    assert!(operator > 0);
    let amount = 50_000_000;
    let union_share = amount * 100 / 10_000;
    let platform_share = amount * 150 / 10_000;
    assert_eq!(operator, amount - union_share - platform_share);
    assert!(operator > amount * 9000 / 10_000);
}

#[test]
fn duplicate_client_seq_never_double_charges() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 50, 500_000_000);
    let first = taps_of(
        &env,
        &[
            row(50, MODE_BUS, 1, 7),
            row(50, MODE_BUS, 1, 7),
            row(50, MODE_BUS, 1, 8),
        ],
    );
    let results = world.fare.tap_batch(&world.validator, &first);
    assert_eq!(results.len(), 3);
    assert_eq!(results.get(0).unwrap().status, TapStatus::Ok);
    assert_eq!(results.get(0).unwrap().charged, 50_000_000);
    assert_eq!(results.get(1).unwrap().status, TapStatus::Duplicate);
    assert_eq!(results.get(1).unwrap().charged, 0);
    assert_eq!(results.get(2).unwrap().status, TapStatus::Ok);
    assert_eq!(results.get(2).unwrap().charged, 50_000_000);
    assert_eq!(world.fare.balance(&50), 400_000_000);
    let owed_once = owed(&world);
    assert_eq!(owed_once, 100_000_000);

    let again = taps_of(&env, &[row(50, MODE_BUS, 1, 7), row(50, MODE_BUS, 1, 8)]);
    let replay = world.fare.tap_batch(&world.validator, &again);
    assert_eq!(replay.get(0).unwrap().status, TapStatus::Duplicate);
    assert_eq!(replay.get(1).unwrap().status, TapStatus::Duplicate);
    assert_eq!(world.fare.balance(&50), 400_000_000);
    assert_eq!(owed(&world), owed_once);
}

/// A replay key must not live for the life of the validator. Inside the window
/// the same `client_seq` does not charge. One ledger past it, that seq is not seen.
#[test]
fn tap_seen_does_not_live_forever() {
    assert!(REPLAY_LEDGERS < INSTANCE_BUMP);
    assert!(REPLAY_LEDGERS < PERSISTENT_BUMP);
    let env = Env::default();
    let world = world(&env);
    fund(&world, 64, 500_000_000);
    let seq = 77_u64;
    let first = world
        .fare
        .tap_seq(&world.validator, &64, &MODE_BUS, &1, &seq);
    assert_eq!(first.status, TapStatus::Ok);
    assert_eq!(first.charged, 50_000_000);
    let written_at = env.ledger().sequence();

    env.ledger()
        .set_sequence_number(written_at + REPLAY_LEDGERS);
    let inside = world
        .fare
        .tap_seq(&world.validator, &64, &MODE_BUS, &1, &seq);
    assert_eq!(inside.status, TapStatus::Duplicate);
    assert_eq!(inside.charged, 0);
    assert_eq!(world.fare.balance(&64), 450_000_000);

    env.ledger()
        .set_sequence_number(written_at + REPLAY_LEDGERS + 1);
    let later = world
        .fare
        .tap_seq(&world.validator, &64, &MODE_BUS, &1, &seq);
    assert_eq!(later.status, TapStatus::Ok);
    assert_eq!(later.charged, 50_000_000);
    assert_eq!(world.fare.balance(&64), 400_000_000);
}

/// A TapSeen written by the previous wasm is persistent. A later call must
/// still treat that seq as a duplicate, without extending the old key.
#[test]
fn legacy_persistent_tap_seen_is_a_duplicate() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 66, 200_000_000);
    let seq = 81_u64;
    let validator = world.validator.clone();
    env.as_contract(&world.fare.address, || {
        env.storage()
            .persistent()
            .set(&DataKey::TapSeen(validator, seq), &true);
    });
    let again = world
        .fare
        .tap_seq(&world.validator, &66, &MODE_BUS, &1, &seq);
    assert_eq!(again.status, TapStatus::Duplicate);
    assert_eq!(again.charged, 0);
    assert_eq!(world.fare.balance(&66), 200_000_000);
}

#[test]
fn mixed_batch_keeps_settlement_equal_to_charged_taps() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 60, 1_000_000_000);
    fund(&world, 61, 1_000_000_000);
    world.fare.set_card_blocked(&world.admin, &61, &true);
    fund(&world, 62, 1);
    fund(&world, 63, 1_000_000_000);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 50_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    // Card 63 has already spent the whole cap.
    assert_eq!(ride(&world, &world.validator, 63, MODE_BUS, 0), 50_000_000);
    let before = owed(&world);

    let batch = taps_of(
        &env,
        &[
            row(60, MODE_BUS, 3, 1),
            row(61, MODE_BUS, 3, 2),
            row(62, MODE_BUS, 3, 3),
            row(60, 9, 3, 4),
            row(63, MODE_BUS, 3, 5),
        ],
    );
    let results = world.fare.tap_batch(&world.validator, &batch);
    assert_eq!(results.get(0).unwrap().status, TapStatus::Ok);
    assert_eq!(results.get(0).unwrap().charged, 50_000_000);
    assert_eq!(results.get(1).unwrap().status, TapStatus::Blocked);
    assert_eq!(
        results.get(2).unwrap().status,
        TapStatus::InsufficientBalance
    );
    assert_eq!(results.get(3).unwrap().status, TapStatus::BadMode);
    assert_eq!(results.get(4).unwrap().status, TapStatus::Ok);
    assert_eq!(results.get(4).unwrap().charged, 0);
    assert!(results.get(4).unwrap().capped);
    assert_eq!(results.get(4).unwrap().fare, 50_000_000);
    assert_eq!(world.fare.balance(&60), 950_000_000);
    assert_eq!(world.fare.balance(&61), 1_000_000_000);
    assert_eq!(world.fare.balance(&62), 1);
    assert_eq!(world.fare.balance(&63), 950_000_000);
    assert_eq!(owed(&world) - before, 50_000_000);
}

#[test]
fn batch_cap_and_transfer_discount_match_single_taps() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.daily_cap = 80_000_000;
    world.fare.set_cfg(&world.admin, &cfg);
    fund(&world, 70, 1_000_000_000);
    fund(&world, 71, 1_000_000_000);

    let together = taps_of(
        &env,
        &[
            row(70, MODE_BUS, 2, 11),
            row(70, MODE_TRAIN, 2, 12),
            row(70, MODE_BUS, 2, 13),
        ],
    );
    let results = world.fare.tap_batch(&world.validator, &together);
    assert_eq!(results.get(0).unwrap().charged, 50_000_000);
    assert!(!results.get(0).unwrap().discounted);
    // Same ledger timestamp, so the train sits inside the bus window.
    // Room left under the 80 GHS cap is 30, which is a partial charge.
    assert_eq!(results.get(1).unwrap().status, TapStatus::Ok);
    assert_eq!(results.get(1).unwrap().charged, 30_000_000);
    assert!(results.get(1).unwrap().discounted);
    assert_eq!(results.get(2).unwrap().status, TapStatus::Ok);
    assert_eq!(results.get(2).unwrap().charged, 0);
    assert!(results.get(2).unwrap().capped);
    assert_eq!(world.fare.balance(&70), 920_000_000);
    assert_eq!(owed(&world), 80_000_000);

    let full = taps_of(
        &env,
        &[row(71, MODE_TRAIN, 4, 21), row(71, MODE_BUS, 4, 22)],
    );
    let plain = world.fare.tap_batch(&world.validator, &full);
    assert_eq!(plain.get(0).unwrap().charged, 80_000_000);
    assert!(!plain.get(0).unwrap().discounted);
    assert_eq!(plain.get(1).unwrap().status, TapStatus::Ok);
    assert_eq!(plain.get(1).unwrap().charged, 0);
    assert!(plain.get(1).unwrap().capped);

    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + 86_400;
    });
    let next_day = taps_of(
        &env,
        &[row(71, MODE_BUS, 4, 23), row(71, MODE_TRAIN, 4, 24)],
    );
    let discounted = world.fare.tap_batch(&world.validator, &next_day);
    assert_eq!(discounted.get(0).unwrap().charged, 50_000_000);
    assert_eq!(discounted.get(1).unwrap().charged, 30_000_000);
    assert!(discounted.get(1).unwrap().discounted);
}

#[test]
fn batch_rejects_inactive_unknown_and_oversized_validators() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 80, 200_000_000);
    let one = taps_of(&env, &[row(80, MODE_BUS, 0, 1)]);
    assert_contract_err(
        world.fare.try_tap_batch(&world.stranger, &one),
        Error::NotRegistered,
    );
    world
        .fare
        .register_validator(&world.admin, &world.stranger, &world.operator, &false);
    assert_contract_err(
        world.fare.try_tap_batch(&world.stranger, &one),
        Error::InactiveValidator,
    );
    assert_eq!(world.fare.balance(&80), 200_000_000);

    let mut huge: std::vec::Vec<TapItem> = std::vec::Vec::new();
    for seq in 0..(MAX_BATCH + 1) {
        huge.push(row(80, MODE_BUS, 0, u64::from(seq) + 100));
    }
    let oversized = taps_of(&env, &huge);
    assert_contract_err(
        world.fare.try_tap_batch(&world.validator, &oversized),
        Error::BatchTooLarge,
    );
    assert_eq!(world.fare.balance(&80), 200_000_000);
    assert_eq!(owed(&world), 0);
}

#[test]
fn batch_requires_validator_auth() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let platform = Address::generate(&env);
    let token_id = env.register(TestToken, (admin.clone(),));
    let settle_id = env.register(Settlement, (admin.clone(), token_id.clone(), platform));
    let fare_id = env.register(
        FareEngine,
        (admin, token_id, settle_id, FareCfg::defaults()),
    );
    let fare = FareEngineClient::new(&env, &fare_id);
    let validator = Address::generate(&env);
    let taps = taps_of(&env, &[row(1, MODE_BUS, 0, 1)]);
    assert!(fare.try_tap_batch(&validator, &taps).is_err());
}

/// Worst-case batch: `MAX_BATCH` distinct bus taps.
///
/// Host meter for this invocation (native registration):
/// instructions 45_541_953, mem_bytes 8_969_280, footprint 391,
/// write_entries 155, write_bytes 19_560, contract_events_size_bytes 9_332.
/// Caps used here: 400_000_000 instructions, 41_943_040 mem bytes,
/// 400 footprint entries, 200 writes, 132_096 write bytes, 16_384 event bytes.
/// A 38-row batch is 401 footprint entries and the host rejects it. The
/// persistent `TapSeen` read is why this is 37 rather than 40.
#[test]
fn max_batch_charges_every_row_once() {
    let env = Env::default();
    let world = world(&env);
    assert_eq!(world.fare.max_batch(), MAX_BATCH);
    let mut items: std::vec::Vec<TapItem> = std::vec::Vec::new();
    for seq in 0..MAX_BATCH {
        let card = 1_000 + u64::from(seq);
        fund(&world, card, 50_000_000);
        items.push(row(card, MODE_BUS, 1, u64::from(seq) + 1));
    }
    let taps = taps_of(&env, &items);
    let results = world.fare.tap_batch(&world.validator, &taps);
    let resources = env.cost_estimate().resources();
    let footprint =
        resources.memory_read_entries + resources.write_entries + resources.disk_read_entries;
    assert_eq!(resources.instructions, 45_541_953);
    assert_eq!(resources.mem_bytes, 8_969_280);
    assert_eq!(footprint, 391);
    assert_eq!(resources.write_entries, 155);
    assert_eq!(resources.write_bytes, 19_560);
    assert_eq!(resources.contract_events_size_bytes, 9_332);
    assert!(resources.instructions < 400_000_000);
    assert!(footprint <= 400);
    assert!(resources.write_entries <= 200);
    assert!(resources.contract_events_size_bytes < 16_384);
    assert_eq!(results.len(), MAX_BATCH);
    let mut charged = 0;
    for index in 0..MAX_BATCH {
        let result = results.get(index).unwrap();
        assert_eq!(result.status, TapStatus::Ok);
        assert_eq!(result.charged, 50_000_000);
        charged += result.charged;
        assert_eq!(world.fare.balance(&(1_000 + u64::from(index))), 0);
    }
    assert_eq!(charged, i128::from(MAX_BATCH) * 50_000_000);
    assert_eq!(owed(&world), charged);
    let split = world.settle.get_split(&world.operator);
    assert_eq!(split.operator_bps, 9_000);
    assert_eq!(split.driver_bps, 0);
}

#[test]
fn late_sync_cannot_settle_more_than_one_days_cap() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 80, 1_000_000_000);
    let backlog = taps_of(
        &env,
        &[
            row(80, MODE_BUS, 1, 1),
            row(80, MODE_BUS, 1, 2),
            row(80, MODE_BUS, 1, 3),
            row(80, MODE_BUS, 1, 4),
            row(80, MODE_BUS, 1, 5),
            row(80, MODE_BUS, 1, 6),
        ],
    );
    let first = world.fare.tap_batch(&world.validator, &backlog);
    let mut charged = 0;
    for index in 0..6 {
        charged += first.get(index).unwrap().charged;
    }
    assert_eq!(charged, 200_000_000);
    assert_eq!(world.fare.spent_today(&80), 200_000_000);
    assert_eq!(first.get(4).unwrap().status, TapStatus::Ok);
    assert_eq!(first.get(4).unwrap().charged, 0);
    assert!(first.get(4).unwrap().capped);
    assert_eq!(first.get(5).unwrap().status, TapStatus::Ok);
    assert!(first.get(5).unwrap().capped);

    env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + DAY_SECONDS;
    });
    let next_day = taps_of(
        &env,
        &[
            row(80, MODE_BUS, 1, 7),
            row(80, MODE_BUS, 1, 8),
            row(80, MODE_BUS, 1, 9),
            row(80, MODE_BUS, 1, 10),
            row(80, MODE_BUS, 1, 11),
            row(80, MODE_BUS, 1, 12),
        ],
    );
    let second = world.fare.tap_batch(&world.validator, &next_day);
    let mut charged_next = 0;
    for index in 0..6 {
        charged_next += second.get(index).unwrap().charged;
    }
    assert_eq!(charged_next, 200_000_000);
    assert_eq!(world.fare.spent_today(&80), 200_000_000);
    assert_eq!(second.get(4).unwrap().status, TapStatus::Ok);
    assert!(second.get(4).unwrap().capped);
    assert_eq!(second.get(4).unwrap().charged, 0);
    assert_eq!(world.fare.balance(&80), 1_000_000_000 - 400_000_000);
}

#[test]
fn balance_and_spent_live_for_thirty_days() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 42, 200_000_000);
    // Both taps belong to this fixture. A process-global sequence can be 9
    // depending on parallel test scheduling and collide with the batch below.
    let first = world.fare.tap_seq(&world.validator, &42, &MODE_BUS, &1, &8);
    assert_eq!(first.status, TapStatus::Ok);
    let taps = taps_of(&env, &[row(42, MODE_TRAIN, 2, 9)]);
    let results = world.fare.tap_batch(&world.validator, &taps);
    assert_eq!(results.get(0).unwrap().status, TapStatus::Ok);

    let day = DAY_START / DAY_SECONDS;
    let validator = world.validator.clone();
    env.as_contract(&world.fare.address, || {
        let bal_ttl = env.storage().persistent().get_ttl(&DataKey::Bal(42));
        let spent_ttl = env.storage().persistent().get_ttl(&DataKey::Spent(42, day));
        let seen_ttl = env
            .storage()
            .temporary()
            .get_ttl(&DataKey::TapSeen(validator, 9));
        assert!(bal_ttl >= PERSISTENT_THRESHOLD);
        assert!(spent_ttl >= PERSISTENT_THRESHOLD);
        // Replay keys are temporary and are not bumped to the 30-day persistent TTL.
        assert_eq!(seen_ttl, REPLAY_LEDGERS);
    });
}

// ---------------------------------------------------------------------------
// v2: idempotent top-up, card ownership, self-service block/withdraw, tap_seq
// ---------------------------------------------------------------------------

fn pref(env: &Env, n: u8) -> BytesN<32> {
    BytesN::from_array(env, &[n; 32])
}

#[test]
fn top_up_ref_credits_once_per_payment_ref() {
    let env = Env::default();
    let world = world(&env);
    assert!(world
        .fare
        .top_up_ref(&world.payer, &7, &100_000_000, &pref(&env, 1)));
    // Replayed webhook: same ref, nothing moves, no panic.
    assert!(!world
        .fare
        .top_up_ref(&world.payer, &7, &100_000_000, &pref(&env, 1)));
    assert_eq!(world.fare.balance(&7), 100_000_000);
    assert!(world
        .fare
        .top_up_ref(&world.payer, &7, &50_000_000, &pref(&env, 2)));
    assert_eq!(world.fare.balance(&7), 150_000_000);
}

#[test]
fn top_up_ref_rejects_non_positive_amounts() {
    let env = Env::default();
    let world = world(&env);
    assert_contract_err(
        world
            .fare
            .try_top_up_ref(&world.payer, &7, &0, &pref(&env, 3)),
        Error::InvalidAmount,
    );
    // The failed call did not burn the ref.
    assert!(world.fare.top_up_ref(&world.payer, &7, &1, &pref(&env, 3)));
}

/// A payment ref is one real transfer. The same ref still does not credit
/// again far past the tap replay window.
#[test]
fn pay_ref_dedups_past_the_replay_window() {
    let env = Env::default();
    let world = world(&env);
    let reference = pref(&env, 9);
    assert!(world
        .fare
        .top_up_ref(&world.payer, &70, &100_000_000, &reference));
    assert!(!world
        .fare
        .top_up_ref(&world.payer, &70, &100_000_000, &reference));
    assert_eq!(world.fare.balance(&70), 100_000_000);
    let written_at = env.ledger().sequence();

    env.ledger()
        .set_sequence_number(written_at + REPLAY_LEDGERS * 2);
    assert!(!world
        .fare
        .top_up_ref(&world.payer, &70, &40_000_000, &reference));
    assert_eq!(world.fare.balance(&70), 100_000_000);
}

#[test]
fn only_the_bound_owner_can_block_or_withdraw() {
    let env = Env::default();
    let world = world(&env);
    let owner = Address::generate(&env);
    fund(&world, 9, 100_000_000);
    assert_eq!(world.fare.owner_of(&9), None);
    assert_contract_err(world.fare.try_owner_block_card(&owner, &9), Error::NotOwner);
    world.fare.bind_card(&world.admin, &9, &owner);
    assert_eq!(world.fare.owner_of(&9), Some(owner.clone()));
    assert_contract_err(
        world
            .fare
            .try_owner_withdraw(&world.stranger, &9, &world.stranger, &1),
        Error::NotOwner,
    );
    assert_contract_err(
        world
            .fare
            .try_bind_card(&world.stranger, &9, &world.stranger),
        Error::Unauthorized,
    );
}

#[test]
fn owner_blocks_a_lost_card_and_cannot_withdraw() {
    let env = Env::default();
    let world = world(&env);
    let owner = Address::generate(&env);
    fund(&world, 11, 100_000_000);
    world.fare.bind_card(&world.admin, &11, &owner);
    world.fare.owner_block_card(&owner, &11);
    assert!(world.fare.card_blocked(&11));
    assert_contract_err(
        try_ride!(&world, &world.validator, 11, MODE_BUS, 1),
        Error::CardBlocked,
    );
    assert_contract_err(
        world
            .fare
            .try_owner_withdraw(&owner, &11, &owner, &60_000_000),
        Error::CardBlocked,
    );
    assert_eq!(world.fare.balance(&11), 100_000_000);
    let token = TokenClient::new(&env, &settlement_token(&world));
    assert_eq!(token.balance(&owner), 0);
}

fn settlement_token(world: &World) -> Address {
    // The pool token is whatever FareEngine was constructed with; read it via
    // a top-up event-free path: the payer's token is the only token minted.
    world.env.as_contract(&world.fare.address, || {
        world
            .env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::Sac)
            .unwrap()
    })
}

#[test]
fn tap_seq_retry_is_duplicate_and_failures_do_not_burn_the_seq() {
    let env = Env::default();
    let world = world(&env);
    // No balance: the tap fails and reverts, seq 1 stays usable.
    assert_contract_err(
        world
            .fare
            .try_tap_seq(&world.validator, &21, &MODE_BUS, &2, &1),
        Error::InsufficientBalance,
    );
    fund(&world, 21, 100_000_000);
    let first = world.fare.tap_seq(&world.validator, &21, &MODE_BUS, &2, &1);
    assert_eq!(first.status, TapStatus::Ok);
    assert_eq!(first.charged, 50_000_000);
    // Lost HTTP response, same seq again: no second charge.
    let again = world.fare.tap_seq(&world.validator, &21, &MODE_BUS, &2, &1);
    assert_eq!(again.status, TapStatus::Duplicate);
    assert_eq!(again.charged, 0);
    assert_eq!(world.fare.balance(&21), 50_000_000);
    // A train inside the window on a new seq is discounted.
    let train = world
        .fare
        .tap_seq(&world.validator, &21, &MODE_TRAIN, &6, &2);
    assert!(train.discounted);
    assert_eq!(train.charged, 40_000_000);
    assert_eq!(owed(&world), 90_000_000);
}

#[test]
fn full_discount_config_is_rejected() {
    let env = Env::default();
    let world = world(&env);
    let mut cfg = FareCfg::defaults();
    cfg.discount_bps = 10_000;
    assert_contract_err(
        world.fare.try_set_cfg(&world.admin, &cfg),
        Error::InvalidCfg,
    );
}

#[test]
fn upgrade_is_admin_only() {
    let env = Env::default();
    let world = world(&env);
    let fake = BytesN::from_array(&env, &[9; 32]);
    assert_contract_err(
        world.fare.try_upgrade(&world.stranger, &fake),
        Error::Unauthorized,
    );
}

#[test]
fn ops_role_is_granted_by_admin_and_scoped() {
    let env = Env::default();
    let world = world(&env);
    let ops = Address::generate(&env);
    assert!(!world.fare.is_ops(&ops));
    assert_contract_err(
        world.fare.try_ops_set_card_blocked(&ops, &7, &true),
        Error::Unauthorized,
    );
    assert_contract_err(
        world.fare.try_set_ops(&world.stranger, &ops, &true),
        Error::Unauthorized,
    );
    world.fare.set_ops(&world.admin, &ops, &true);
    assert!(world.fare.is_ops(&ops));
    world.fare.ops_set_card_blocked(&ops, &7, &true);
    assert!(world.fare.card_blocked(&7));
    world.fare.ops_set_card_blocked(&ops, &7, &false);
    assert!(!world.fare.card_blocked(&7));
    // Scoped: the role does not open admin entry points.
    assert_contract_err(
        world.fare.try_set_cfg(&ops, &FareCfg::defaults()),
        Error::Unauthorized,
    );
    assert_contract_err(
        world.fare.try_bind_card(&ops, &7, &ops),
        Error::Unauthorized,
    );
    assert_contract_err(
        world.fare.try_register_validator(&ops, &ops, &ops, &true),
        Error::Unauthorized,
    );
    world.fare.set_ops(&world.admin, &ops, &false);
    assert!(!world.fare.is_ops(&ops));
    assert_contract_err(
        world.fare.try_ops_set_card_blocked(&ops, &7, &true),
        Error::Unauthorized,
    );
}

#[test]
fn ops_role_switches_a_validator_without_moving_its_revenue() {
    let env = Env::default();
    let world = world(&env);
    let ops = Address::generate(&env);
    world.fare.set_ops(&world.admin, &ops, &true);
    world
        .fare
        .ops_set_validator_active(&ops, &world.validator, &false);
    let reg = world.fare.validator(&world.validator);
    assert!(!reg.active);
    assert_eq!(reg.operator, world.operator);
    fund(&world, 3, 100_000_000);
    assert_contract_err(
        try_ride!(&world, &world.validator, 3, MODE_BUS, 0),
        Error::InactiveValidator,
    );
    world
        .fare
        .ops_set_validator_active(&ops, &world.validator, &true);
    ride(&world, &world.validator, 3, MODE_BUS, 0);
    assert_contract_err(
        world
            .fare
            .try_ops_set_validator_active(&ops, &world.stranger, &true),
        Error::NotRegistered,
    );
}

/// A stolen passkey is the owner. The fraud desk's block must stop
/// `owner_withdraw` from paying that passkey's chosen address.
#[test]
fn blocked_owner_withdraw_is_refused() {
    let env = Env::default();
    let world = world(&env);
    let owner = Address::generate(&env);
    let thief = Address::generate(&env);
    let ops = Address::generate(&env);
    fund(&world, 81, 100_000_000);
    world.fare.bind_card(&world.admin, &81, &owner);
    world.fare.set_ops(&world.admin, &ops, &true);
    world.fare.ops_set_card_blocked(&ops, &81, &true);
    assert!(world.fare.card_blocked(&81));
    assert_contract_err(
        world
            .fare
            .try_owner_withdraw(&owner, &81, &thief, &100_000_000),
        Error::CardBlocked,
    );
    assert_eq!(world.fare.balance(&81), 100_000_000);
    let token = TokenClient::new(&env, &settlement_token(&world));
    assert_eq!(token.balance(&thief), 0);
    assert_eq!(token.balance(&owner), 0);
}

/// An open card still pays the address the owner chooses.
#[test]
fn unblocked_owner_withdraw_still_pays_the_chosen_address() {
    let env = Env::default();
    let world = world(&env);
    let owner = Address::generate(&env);
    let payout = Address::generate(&env);
    fund(&world, 82, 100_000_000);
    world.fare.bind_card(&world.admin, &82, &owner);
    assert!(!world.fare.card_blocked(&82));
    world.fare.owner_withdraw(&owner, &82, &payout, &40_000_000);
    assert_eq!(world.fare.balance(&82), 60_000_000);
    let token = TokenClient::new(&env, &settlement_token(&world));
    assert_eq!(token.balance(&payout), 40_000_000);
    assert_eq!(token.balance(&owner), 0);
}

fn bind_funded(world: &World, card: u64, amount: i128) -> (Address, Address) {
    let owner = Address::generate(world.env);
    let ops = Address::generate(world.env);
    fund(world, card, amount);
    world.fare.bind_card(&world.admin, &card, &owner);
    world.fare.set_ops(&world.admin, &ops, &true);
    (owner, ops)
}

/// The recovery address is chosen by the owner, and only while the card is open.
/// Ops and admin cannot point it at an address they pick.
#[test]
fn recovery_address_requires_the_owner_and_is_rejected_while_blocked() {
    let env = Env::default();
    let world = world(&env);
    let (owner, ops) = bind_funded(&world, 83, 50_000_000);
    let cold = Address::generate(&env);
    let thief = Address::generate(&env);
    assert_contract_err(
        world
            .fare
            .try_owner_set_recovery(&world.stranger, &83, &thief),
        Error::NotOwner,
    );
    assert_contract_err(
        world.fare.try_owner_set_recovery(&ops, &83, &thief),
        Error::NotOwner,
    );
    assert_contract_err(
        world.fare.try_owner_set_recovery(&world.admin, &83, &thief),
        Error::NotOwner,
    );
    world.fare.owner_set_recovery(&owner, &83, &cold);
    world.fare.owner_set_recovery(&owner, &83, &thief);
    world.fare.owner_set_recovery(&owner, &83, &cold);
    world.fare.ops_set_card_blocked(&ops, &83, &true);
    assert_contract_err(
        world.fare.try_owner_set_recovery(&owner, &83, &thief),
        Error::CardBlocked,
    );
    assert_contract_err(
        world.fare.try_owner_set_recovery(&ops, &83, &thief),
        Error::NotOwner,
    );
}

/// Ops sends the whole balance to the recovery address stored before the block.
/// There is no destination argument. A second call does not pay again.
#[test]
fn ops_refund_pays_the_prebound_recovery_once() {
    let env = Env::default();
    let world = world(&env);
    let (owner, ops) = bind_funded(&world, 84, 80_000_000);
    let first = Address::generate(&env);
    let recovery = Address::generate(&env);
    world.fare.owner_set_recovery(&owner, &84, &first);
    world.fare.owner_set_recovery(&owner, &84, &recovery);
    world.fare.ops_set_card_blocked(&ops, &84, &true);
    assert_contract_err(
        world
            .fare
            .try_owner_withdraw(&owner, &84, &world.stranger, &80_000_000),
        Error::CardBlocked,
    );
    assert_contract_err(
        world.fare.try_ops_refund(&world.stranger, &84),
        Error::Unauthorized,
    );
    assert_contract_err(world.fare.try_ops_refund(&owner, &84), Error::Unauthorized);
    assert_eq!(world.fare.balance(&84), 80_000_000);

    world.fare.ops_refund(&ops, &84);
    let emitted = CardRefund {
        card: 84,
        to: recovery.clone(),
        by: ops.clone(),
        amount: 80_000_000,
    }
    .to_xdr(&env, &world.fare.address);
    let events = env.events().all();
    assert!(
        events.events().iter().any(|event| event == &emitted),
        "refund should emit CardRefund to the pre-bound recovery address"
    );
    assert_eq!(world.fare.balance(&84), 0);
    let token = TokenClient::new(&env, &settlement_token(&world));
    assert_eq!(token.balance(&recovery), 80_000_000);
    assert_eq!(token.balance(&first), 0);
    assert_eq!(token.balance(&owner), 0);
    assert_eq!(token.balance(&world.stranger), 0);

    assert_contract_err(world.fare.try_ops_refund(&ops, &84), Error::InvalidAmount);
    assert_eq!(world.fare.balance(&84), 0);
    assert_eq!(token.balance(&recovery), 80_000_000);
}

/// Admin may refund. The tokens still go only to the pre-bound recovery address.
#[test]
fn admin_refund_pays_the_prebound_recovery() {
    let env = Env::default();
    let world = world(&env);
    let (owner, ops) = bind_funded(&world, 85, 25_000_000);
    let recovery = Address::generate(&env);
    world.fare.owner_set_recovery(&owner, &85, &recovery);
    world.fare.ops_set_card_blocked(&ops, &85, &true);
    world.fare.ops_refund(&world.admin, &85);
    assert_eq!(world.fare.balance(&85), 0);
    let token = TokenClient::new(&env, &settlement_token(&world));
    assert_eq!(token.balance(&recovery), 25_000_000);
    assert_eq!(token.balance(&world.admin), 0);
    assert_eq!(token.balance(&ops), 0);
}

/// A block with no recovery address does not let ops pick a destination.
#[test]
fn refund_without_a_recovery_address_is_refused() {
    let env = Env::default();
    let world = world(&env);
    let (owner, ops) = bind_funded(&world, 86, 70_000_000);
    world.fare.ops_set_card_blocked(&ops, &86, &true);
    assert_contract_err(world.fare.try_ops_refund(&ops, &86), Error::NotRegistered);
    assert_contract_err(
        world.fare.try_ops_refund(&world.admin, &86),
        Error::NotRegistered,
    );
    assert_eq!(world.fare.balance(&86), 70_000_000);
    let token = TokenClient::new(&env, &settlement_token(&world));
    assert_eq!(token.balance(&owner), 0);
    assert_eq!(token.balance(&ops), 0);
}
