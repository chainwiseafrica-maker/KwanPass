#![cfg(test)]

extern crate std;

use super::*;
use settlement::test_token::{TestToken, TestTokenClient};
use settlement::{Settlement, SettlementClient};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::TokenClient,
    Address, Env, InvokeError,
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
    let settle_id = env.register(Settlement, (admin.clone(), token_id.clone(), platform.clone()));
    let fare_id = env.register(
        FareEngine,
        (admin.clone(), token_id.clone(), settle_id.clone(), FareCfg::defaults()),
    );
    let fare = FareEngineClient::new(env, &fare_id);
    let settle = SettlementClient::new(env, &settle_id);
    settle.set_callers(&admin, &fare_id, &taxi);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9750, &0, &100, &150);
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
        stranger,
    }
}

fn fund(world: &World, card: u64, amount: i128) {
    world.fare.top_up(&world.payer, &card, &amount);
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
    assert_eq!(world.fare.tap(&world.validator, &1, &MODE_BUS, &0), 50_000_000);
    assert_eq!(world.fare.tap(&world.validator, &1, &MODE_BUS, &0), 50_000_000);
    assert_eq!(world.fare.balance(&1), 100_000_000);
    assert_contract_err(world.fare.try_tap(&world.validator, &1, &MODE_BUS, &0), Error::CapReached);
    assert_eq!(world.fare.balance(&1), 100_000_000);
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
    assert_eq!(world.fare.tap(&world.validator, &2, &MODE_BUS, &4), 50_000_000);
    assert_eq!(world.fare.tap(&world.validator, &2, &MODE_BUS, &4), 30_000_000);
    assert_eq!(world.fare.balance(&2), 120_000_000);
    assert!(world.settle.pending(&world.operator) > 0);
    assert_contract_err(world.fare.try_tap(&world.validator, &2, &MODE_BUS, &0), Error::CapReached);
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
    assert_eq!(world.fare.tap(&world.validator, &3, &MODE_BUS, &0), 50_000_000);
    assert_contract_err(world.fare.try_tap(&world.validator, &3, &MODE_BUS, &0), Error::CapReached);
    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + 86_400;
    });
    assert_eq!(world.fare.tap(&world.validator, &3, &MODE_BUS, &0), 50_000_000);
    assert_eq!(world.fare.balance(&3), 100_000_000);
}

#[test]
fn train_window_bounds() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 10, 1_000_000_000);
    fund(&world, 11, 1_000_000_000);
    fund(&world, 12, 1_000_000_000);
    assert_eq!(world.fare.tap(&world.validator, &12, &MODE_TRAIN, &0), 80_000_000);

    assert_eq!(world.fare.tap(&world.validator, &10, &MODE_BUS, &2), 50_000_000);
    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + 3_600;
    });
    assert_eq!(world.fare.tap(&world.validator, &10, &MODE_TRAIN, &2), 40_000_000);

    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START;
    });
    assert_eq!(world.fare.tap(&world.validator, &11, &MODE_BUS, &2), 50_000_000);
    world.env.ledger().with_mut(|ledger| {
        ledger.timestamp = DAY_START + 3_601;
    });
    assert_eq!(world.fare.tap(&world.validator, &11, &MODE_TRAIN, &2), 80_000_000);
}

#[test]
fn blocked_card_is_rejected() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 20, 100_000_000);
    world.fare.set_card_blocked(&world.admin, &20, &true);
    assert_contract_err(
        world.fare.try_tap(&world.validator, &20, &MODE_BUS, &0),
        Error::CardBlocked,
    );
    assert_eq!(world.fare.balance(&20), 100_000_000);
    world.fare.set_card_blocked(&world.admin, &20, &false);
    assert_eq!(world.fare.tap(&world.validator, &20, &MODE_BUS, &0), 50_000_000);
}

#[test]
fn unregistered_and_inactive_validators_are_rejected() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 21, 100_000_000);
    assert_contract_err(
        world.fare.try_tap(&world.stranger, &21, &MODE_BUS, &0),
        Error::NotRegistered,
    );
    world.fare.register_validator(&world.admin, &world.stranger, &world.operator, &false);
    assert_contract_err(
        world.fare.try_tap(&world.stranger, &21, &MODE_BUS, &0),
        Error::InactiveValidator,
    );
    assert_eq!(world.fare.balance(&21), 100_000_000);
    world.fare.register_validator(&world.admin, &world.stranger, &world.operator, &true);
    assert_eq!(world.fare.tap(&world.stranger, &21, &MODE_BUS, &0), 50_000_000);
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
        world.fare.try_tap(&world.validator, &22, &MODE_BUS, &0),
        Error::InsufficientBalance,
    );
    assert_eq!(world.fare.balance(&22), 1);
    fund(&world, 22, 50_000_000);
    assert_eq!(world.fare.tap(&world.validator, &22, &MODE_BUS, &0), 50_000_000);
}

#[test]
fn non_admin_calls_are_rejected() {
    let env = Env::default();
    let world = world(&env);
    let cfg = FareCfg::defaults();
    assert_contract_err(world.fare.try_set_cfg(&world.stranger, &cfg), Error::Unauthorized);
    assert_contract_err(
        world.fare.try_register_validator(&world.stranger, &world.validator, &world.operator, &true),
        Error::Unauthorized,
    );
    assert_contract_err(
        world.fare.try_set_card_blocked(&world.stranger, &1, &true),
        Error::Unauthorized,
    );
    assert_contract_err(
        world.fare.try_set_taxi_tariff(&world.stranger, &world.stranger),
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
    assert!(fare.try_tap(&validator, &1, &MODE_BUS, &0).is_err());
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
    assert_eq!(world.fare.tap(&world.validator, &30, &MODE_BUS, &0), 50_000_000);
    assert_contract_err(world.fare.try_tap(&world.validator, &30, &MODE_BUS, &0), Error::CapReached);

    let taxi = Address::generate(&env);
    world.fare.set_taxi_tariff(&world.admin, &taxi);
    // 3.2 km and 4 minutes of waiting, charged in full after the cap is used up.
    world.fare.debit_for_taxi(&taxi, &30, &216_000_000);
    assert_eq!(world.fare.balance(&30), 500_000_000 - 50_000_000 - 216_000_000);
    // The bus cap is unchanged, so another bus is still rejected.
    assert_contract_err(world.fare.try_tap(&world.validator, &30, &MODE_BUS, &0), Error::CapReached);
    assert_contract_err(world.fare.try_tap(&world.validator, &30, &MODE_TRAIN, &0), Error::CapReached);

    world.fare.set_card_blocked(&world.admin, &30, &true);
    assert_contract_err(world.fare.try_debit_for_taxi(&taxi, &30, &1), Error::CardBlocked);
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
    assert_contract_err(world.fare.try_debit_for_taxi(&taxi, &31, &11), Error::InsufficientBalance);
    assert_eq!(world.fare.balance(&31), 10);
    fund(&world, 31, 50_000_000);
    assert_eq!(world.fare.tap(&world.validator, &31, &MODE_BUS, &0), 50_000_000);
    assert_contract_err(world.fare.try_tap(&world.validator, &31, &MODE_BUS, &0), Error::CapReached);
}

#[test]
fn bus_tap_forwards_the_fare_to_settlement() {
    let env = Env::default();
    let world = world(&env);
    fund(&world, 40, 50_000_000);
    assert_eq!(world.fare.tap(&world.validator, &40, &MODE_BUS, &9), 50_000_000);
    assert_eq!(world.fare.balance(&40), 0);
    let operator = world.settle.pending(&world.operator);
    assert!(operator > 0);
    assert_eq!(operator, 50_000_000 * 9750 / 10_000 + (50_000_000 - 50_000_000 * 9750 / 10_000 - 50_000_000 * 100 / 10_000 - 50_000_000 * 150 / 10_000));
}
