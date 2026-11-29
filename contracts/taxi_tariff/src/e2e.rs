#![cfg(test)]

extern crate std;

use super::*;
use fare_engine::{FareCfg, FareEngine, FareEngineClient, MODE_BUS, MODE_TRAIN};
use settlement::test_token::{TestToken, TestTokenClient};
use settlement::{Settlement, SettlementClient};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::TokenClient,
    Address, BytesN, Env, InvokeError,
};

fn pay_ref(env: &Env, n: u8) -> BytesN<32> {
    let mut bytes = [0u8; 32];
    bytes[0] = 9;
    bytes[31] = n;
    BytesN::from_array(env, &bytes)
}

fn credit(fare: &FareEngineClient, env: &Env, payer: &Address, card: u64, amount: i128, n: u8) {
    assert!(fare.top_up_ref(payer, &card, &amount, &pay_ref(env, n)));
}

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

fn trip(env: &Env, n: u8) -> BytesN<32> {
    let mut bytes = [0u8; 32];
    bytes[31] = n;
    BytesN::from_array(env, &bytes)
}

#[test]
fn quote_equals_pay_trip_and_replay_is_rejected() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_006_400;
    });
    let admin = Address::generate(&env);
    let payer = Address::generate(&env);
    let driver = Address::generate(&env);
    let operator = Address::generate(&env);
    let union_addr = Address::generate(&env);
    let platform = Address::generate(&env);
    let validator = Address::generate(&env);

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
    let taxi_id = env.register(
        TaxiTariff,
        (admin.clone(), fare_id.clone(), settle_id.clone()),
    );

    let token = TokenClient::new(&env, &token_id);
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);

    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    fare.register_validator(&admin, &validator, &operator, &true);
    taxi.set_operator(&admin, &driver);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    TestTokenClient::new(&env, &token_id).mint(&payer, &1_000_000_000);
    credit(&fare, &env, &payer, 1001, 1_000_000_000, 1);
    let holder = Address::generate(&env);
    fare.bind_card(&admin, &1001, &holder);
    taxi.authorize_tap(&holder, &1001, &driver);

    let quoted = taxi.quote(&1, &1, &200, &0);
    assert_eq!(quoted, 106_000_000);
    let paid = taxi.pay_trip(&driver, &1001, &1, &1, &200, &0, &trip(&env, 1));
    assert_eq!(paid, quoted);
    assert_eq!(fare.balance(&1001), 1_000_000_000 - paid);
    assert_contract_err(
        taxi.try_pay_trip(&driver, &1001, &1, &1, &200, &0, &trip(&env, 1)),
        Error::Replay,
    );
    assert_eq!(fare.balance(&1001), 1_000_000_000 - paid);
    let _ = token;
}

#[test]
fn top_up_bus_discounted_train_taxi_and_withdraw() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_006_400;
    });
    let admin = Address::generate(&env);
    let payer = Address::generate(&env);
    let driver = Address::generate(&env);
    let operator = Address::generate(&env);
    let union_addr = Address::generate(&env);
    let platform = Address::generate(&env);
    let validator = Address::generate(&env);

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
    let taxi_id = env.register(
        TaxiTariff,
        (admin.clone(), fare_id.clone(), settle_id.clone()),
    );

    let token = TokenClient::new(&env, &token_id);
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);

    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    fare.register_validator(&admin, &validator, &operator, &true);
    taxi.set_operator(&admin, &driver);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);

    TestTokenClient::new(&env, &token_id).mint(&payer, &1_000_000_000);
    credit(&fare, &env, &payer, 1001, 1_000_000_000, 2);
    let holder = Address::generate(&env);
    fare.bind_card(&admin, &1001, &holder);
    taxi.authorize_tap(&holder, &1001, &driver);
    assert_eq!(fare.balance(&1001), 1_000_000_000);
    assert_eq!(token.balance(&fare_id), 1_000_000_000);

    let bus = fare.tap_seq(&validator, &1001, &MODE_BUS, &3, &1).charged;
    assert_eq!(bus, 50_000_000);
    let train = fare.tap_seq(&validator, &1001, &MODE_TRAIN, &3, &2).charged;
    assert_eq!(train, 40_000_000);
    let taxi_fare = taxi.pay_trip(&driver, &1001, &1, &1, &200, &0, &trip(&env, 9));
    assert_eq!(taxi_fare, 106_000_000);
    assert_eq!(fare.balance(&1001), 1_000_000_000 - bus - train - taxi_fare);
    assert_eq!(token.balance(&fare_id), fare.balance(&1001));

    let operator_due = settle.pending(&operator);
    let driver_due = settle.pending(&driver);
    let union_due = settle.pending(&union_addr);
    let platform_due = settle.pending(&platform);
    assert_eq!(
        operator_due + driver_due + union_due + platform_due,
        bus + train + taxi_fare
    );
    assert_eq!(driver_due, 103_350_000);
    assert!(driver_due > operator_due);

    assert_eq!(settle.withdraw(&driver), driver_due);
    assert_eq!(settle.pending(&driver), 0);
    assert_eq!(token.balance(&driver), driver_due);
    assert_eq!(settle.withdraw(&operator), operator_due);
    assert_eq!(settle.withdraw(&union_addr), union_due);
    assert_eq!(settle.withdraw(&platform), platform_due);
    assert_eq!(token.balance(&operator), operator_due);
    assert_eq!(token.balance(&union_addr), union_due);
    assert_eq!(token.balance(&platform), platform_due);
    assert_eq!(token.balance(&settle_id), 0);
}

/// A signature from an account that is not the card holder, and that the holder
/// did not authorize, must not move card 1001. `mock_all_auths` stands in for
/// "the stranger signed". The card has no owner and no tap grant.
#[test]
fn stranger_signature_must_not_debit_a_card() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_006_400;
    });
    let admin = Address::generate(&env);
    let payer = Address::generate(&env);
    let operator = Address::generate(&env);
    let union_addr = Address::generate(&env);
    let platform = Address::generate(&env);
    let registered_driver = Address::generate(&env);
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
    let taxi_id = env.register(
        TaxiTariff,
        (admin.clone(), fare_id.clone(), settle_id.clone()),
    );
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);
    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    settle.set_split(&admin, &registered_driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    taxi.set_operator(&admin, &registered_driver);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    TestTokenClient::new(&env, &token_id).mint(&payer, &1_000_000_000);
    credit(&fare, &env, &payer, 1001, 500_000_000, 3);
    let stranger = Address::generate(&env);
    let before = fare.balance(&1001);
    let result = taxi.try_pay_trip(&stranger, &1001, &1, &1, &0, &0, &trip(&env, 9));
    let after = fare.balance(&1001);
    assert!(
        result.is_err(),
        "pay_trip accepted a stranger. balance {before} -> {after}. result {result:?}"
    );
    assert_eq!(
        after, before,
        "card balance moved for an unregistered driver"
    );
    let _ = payer;
}

/// The registered operator is still an arbitrary account relative to a card
/// with no owner. Allowlisting them does not open the card.
#[test]
fn ownerless_card_is_not_debitable_by_an_allowlisted_driver() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_006_400;
    });
    let admin = Address::generate(&env);
    let payer = Address::generate(&env);
    let driver = Address::generate(&env);
    let operator = Address::generate(&env);
    let union_addr = Address::generate(&env);
    let platform = Address::generate(&env);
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
    let taxi_id = env.register(
        TaxiTariff,
        (admin.clone(), fare_id.clone(), settle_id.clone()),
    );
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);
    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    taxi.set_operator(&admin, &driver);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    taxi.allow_driver(&admin, &driver, &true);
    TestTokenClient::new(&env, &token_id).mint(&payer, &500_000_000);
    credit(&fare, &env, &payer, 1001, 500_000_000, 3);
    assert_contract_err(
        taxi.try_bind_tap(&admin, &1001, &driver),
        Error::Unauthorized,
    );
    let before = fare.balance(&1001);
    assert_contract_err(
        taxi.try_pay_trip(&driver, &1001, &1, &1, &0, &0, &trip(&env, 3)),
        Error::Unauthorized,
    );
    assert_eq!(fare.balance(&1001), before);
}

#[test]
fn holder_authorization_lets_the_named_driver_debit_once() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_006_400;
    });
    let admin = Address::generate(&env);
    let payer = Address::generate(&env);
    let holder = Address::generate(&env);
    let driver = Address::generate(&env);
    let stranger = Address::generate(&env);
    let operator = Address::generate(&env);
    let union_addr = Address::generate(&env);
    let platform = Address::generate(&env);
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
    let taxi_id = env.register(
        TaxiTariff,
        (admin.clone(), fare_id.clone(), settle_id.clone()),
    );
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);
    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    taxi.set_operator(&admin, &operator);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    TestTokenClient::new(&env, &token_id).mint(&payer, &500_000_000);
    credit(&fare, &env, &payer, 42, 500_000_000, 4);
    fare.bind_card(&admin, &42, &holder);
    assert_contract_err(
        taxi.try_pay_trip(&stranger, &42, &1, &1, &0, &0, &trip(&env, 4)),
        Error::Unauthorized,
    );
    assert_eq!(fare.balance(&42), 500_000_000);
    taxi.authorize_tap(&holder, &42, &driver);
    let paid = taxi.pay_trip(&driver, &42, &1, &1, &0, &0, &trip(&env, 4));
    assert_eq!(paid, 100_000_000);
    assert_eq!(fare.balance(&42), 400_000_000);
    // The grant is spent. A second trip needs a new authorization.
    assert_contract_err(
        taxi.try_pay_trip(&driver, &42, &1, &1, &0, &0, &trip(&env, 5)),
        Error::Unauthorized,
    );
    assert_eq!(fare.balance(&42), 400_000_000);
    // The holder can pay from their own signature, with no grant.
    let self_paid = taxi.pay_trip(&holder, &42, &1, &1, &0, &0, &trip(&env, 6));
    assert_eq!(self_paid, 100_000_000);
    assert_eq!(fare.balance(&42), 300_000_000);
}

#[test]
fn admin_binds_an_allowlisted_driver_to_an_owned_card() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_006_400;
    });
    let admin = Address::generate(&env);
    let payer = Address::generate(&env);
    let holder = Address::generate(&env);
    let driver = Address::generate(&env);
    let stranger = Address::generate(&env);
    let operator = Address::generate(&env);
    let union_addr = Address::generate(&env);
    let platform = Address::generate(&env);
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
    let taxi_id = env.register(
        TaxiTariff,
        (admin.clone(), fare_id.clone(), settle_id.clone()),
    );
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);
    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    taxi.set_operator(&admin, &operator);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    TestTokenClient::new(&env, &token_id).mint(&payer, &500_000_000);
    credit(&fare, &env, &payer, 7, 500_000_000, 5);
    fare.bind_card(&admin, &7, &holder);
    assert_contract_err(taxi.try_bind_tap(&admin, &7, &driver), Error::Unauthorized);
    taxi.allow_driver(&admin, &driver, &true);
    assert_contract_err(
        taxi.try_bind_tap(&stranger, &7, &driver),
        Error::Unauthorized,
    );
    taxi.bind_tap(&admin, &7, &driver);
    let paid = taxi.pay_trip(&driver, &7, &1, &1, &0, &0, &trip(&env, 8));
    assert_eq!(paid, 100_000_000);
    assert_eq!(fare.balance(&7), 400_000_000);
    assert_contract_err(
        taxi.try_pay_trip(&driver, &7, &1, &1, &0, &0, &trip(&env, 9)),
        Error::Unauthorized,
    );
}

/// The relay refuses `pay_trip` above 200_000 metres or 7_200 wait seconds.
/// A direct caller must get the same refusal, before any debit.
#[test]
fn pay_trip_rejects_metres_or_wait_above_the_relay_cap() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_006_400;
    });
    let admin = Address::generate(&env);
    let payer = Address::generate(&env);
    let driver = Address::generate(&env);
    let operator = Address::generate(&env);
    let union_addr = Address::generate(&env);
    let platform = Address::generate(&env);
    let holder = Address::generate(&env);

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
    let taxi_id = env.register(
        TaxiTariff,
        (admin.clone(), fare_id.clone(), settle_id.clone()),
    );
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);
    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9000, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    taxi.set_operator(&admin, &driver);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);

    // Enough KGHS that the uncapped 200_001 m fare (about 610 GHS) would debit.
    let funded = 20_000_000_000_i128;
    TestTokenClient::new(&env, &token_id).mint(&payer, &funded);
    credit(&fare, &env, &payer, 1001, funded, 6);
    fare.bind_card(&admin, &1001, &holder);
    taxi.authorize_tap(&holder, &1001, &driver);
    assert_eq!(fare.balance(&1001), funded);

    // The relay's own ceilings still quote.
    assert_eq!(taxi.quote(&1, &1, &200_000, &0), 6_100_000_000);
    assert_eq!(taxi.quote(&1, &1, &0, &7_200), 700_000_000);

    assert_contract_err(taxi.try_quote(&1, &1, &200_001, &0), Error::InvalidAmount);
    assert_contract_err(taxi.try_quote(&1, &1, &0, &7_201), Error::InvalidAmount);
    assert_contract_err(
        taxi.try_pay_trip(&driver, &1001, &1, &1, &200_001, &0, &trip(&env, 11)),
        Error::InvalidAmount,
    );
    assert_eq!(fare.balance(&1001), funded);
    assert_contract_err(
        taxi.try_pay_trip(&driver, &1001, &1, &1, &0, &7_201, &trip(&env, 12)),
        Error::InvalidAmount,
    );
    assert_eq!(fare.balance(&1001), funded);

    let paid = taxi.pay_trip(&driver, &1001, &1, &1, &200, &0, &trip(&env, 13));
    assert_eq!(paid, 106_000_000);
    assert_eq!(fare.balance(&1001), funded - paid);
}
