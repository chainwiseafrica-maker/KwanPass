#![cfg(test)]

extern crate std;

use super::*;
use fare_engine::{FareCfg, FareEngine, FareEngineClient, MODE_BUS, MODE_TRAIN};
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
    let settle_id = env.register(Settlement, (admin.clone(), token_id.clone(), platform.clone()));
    let fare_id = env.register(
        FareEngine,
        (admin.clone(), token_id.clone(), settle_id.clone(), FareCfg::defaults()),
    );
    let taxi_id = env.register(TaxiTariff, (admin.clone(), fare_id.clone(), settle_id.clone()));

    let token = TokenClient::new(&env, &token_id);
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);

    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9750, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    fare.register_validator(&admin, &validator, &operator, &true);
    taxi.set_operator(&admin, &driver);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    TestTokenClient::new(&env, &token_id).mint(&payer, &1_000_000_000);
    fare.top_up(&payer, &1001, &1_000_000_000);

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
    let settle_id = env.register(Settlement, (admin.clone(), token_id.clone(), platform.clone()));
    let fare_id = env.register(
        FareEngine,
        (admin.clone(), token_id.clone(), settle_id.clone(), FareCfg::defaults()),
    );
    let taxi_id = env.register(TaxiTariff, (admin.clone(), fare_id.clone(), settle_id.clone()));

    let token = TokenClient::new(&env, &token_id);
    let fare = FareEngineClient::new(&env, &fare_id);
    let settle = SettlementClient::new(&env, &settle_id);
    let taxi = TaxiTariffClient::new(&env, &taxi_id);

    settle.set_callers(&admin, &fare_id, &taxi_id);
    settle.set_union(&admin, &union_addr);
    settle.set_split(&admin, &operator, &9750, &0, &100, &150);
    settle.set_split(&admin, &driver, &0, &9750, &100, &150);
    fare.set_taxi_tariff(&admin, &taxi_id);
    fare.register_validator(&admin, &validator, &operator, &true);
    taxi.set_operator(&admin, &driver);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);

    TestTokenClient::new(&env, &token_id).mint(&payer, &1_000_000_000);
    fare.top_up(&payer, &1001, &1_000_000_000);
    assert_eq!(fare.balance(&1001), 1_000_000_000);
    assert_eq!(token.balance(&fare_id), 1_000_000_000);

    let bus = fare.tap(&validator, &1001, &MODE_BUS, &3);
    assert_eq!(bus, 50_000_000);
    let train = fare.tap(&validator, &1001, &MODE_TRAIN, &3);
    assert_eq!(train, 40_000_000);
    let taxi_fare = taxi.pay_trip(&driver, &1001, &1, &1, &200, &0, &trip(&env, 9));
    assert_eq!(taxi_fare, 106_000_000);
    assert_eq!(fare.balance(&1001), 1_000_000_000 - bus - train - taxi_fare);
    assert_eq!(token.balance(&fare_id), fare.balance(&1001));

    let operator_due = settle.pending(&operator);
    let driver_due = settle.pending(&driver);
    let union_due = settle.pending(&union_addr);
    let platform_due = settle.pending(&platform);
    assert_eq!(operator_due + driver_due + union_due + platform_due, bus + train + taxi_fare);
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
