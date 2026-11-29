#![cfg(test)]

extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    Address, Env, IntoVal, InvokeError,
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

fn client(env: &Env) -> (TaxiTariffClient<'_>, Address) {
    env.mock_all_auths();
    let admin = Address::generate(env);
    let fare = Address::generate(env);
    let settlement = Address::generate(env);
    let id = env.register(TaxiTariff, (admin.clone(), fare, settlement));
    (TaxiTariffClient::new(env, &id), admin)
}

#[test]
fn quote_matches_the_shared_fare() {
    let env = Env::default();
    let (taxi, admin) = client(&env);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    let stored = taxi.get_tariff(&1, &1);
    assert_eq!(stored.base, 100_000_000);
    assert_eq!(stored.per_km, 30_000_000);
    assert_eq!(stored.per_min_wait, 5_000_000);
    assert_eq!(taxi.quote(&1, &1, &1500, &90), 152_500_000);
    assert_eq!(taxi.quote(&1, &1, &1, &0), 100_030_000);
    assert_eq!(taxi.quote(&1, &1, &0, &1), 100_000_000 + 5_000_000 / 60);
}

#[test]
fn unknown_tariff_is_rejected() {
    let env = Env::default();
    let (taxi, admin) = client(&env);
    taxi.set_tariff(&admin, &1, &1, &100_000_000, &30_000_000, &5_000_000);
    assert_contract_err(taxi.try_quote(&2, &1, &0, &0), Error::UnknownTariff);
    assert_contract_err(taxi.try_quote(&1, &9, &0, &0), Error::UnknownTariff);
    let driver = Address::generate(&env);
    assert_contract_err(
        taxi.try_pay_trip(&driver, &1001, &2, &1, &0, &0, &trip(&env, 1)),
        Error::UnknownTariff,
    );
}

#[test]
fn unauthorized_driver_is_rejected() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let id = env.register(
        TaxiTariff,
        (admin, Address::generate(&env), Address::generate(&env)),
    );
    let taxi = TaxiTariffClient::new(&env, &id);
    let driver = Address::generate(&env);
    assert!(taxi
        .try_pay_trip(&driver, &1001, &1, &1, &0, &0, &trip(&env, 1))
        .is_err());
}

#[test]
fn non_admin_cannot_set_tariff() {
    let env = Env::default();
    let (taxi, _admin) = client(&env);
    let stranger = Address::generate(&env);
    assert_contract_err(
        taxi.try_set_tariff(&stranger, &1, &1, &1, &1, &1),
        Error::Unauthorized,
    );
}

#[test]
fn upgrade_is_admin_only() {
    let env = Env::default();
    let (taxi, _admin) = client(&env);
    let stranger = Address::generate(&env);
    let fake = BytesN::from_array(&env, &[9; 32]);
    assert_contract_err(taxi.try_upgrade(&stranger, &fake), Error::Unauthorized);
}

#[test]
fn upgrade_stranger_auth_is_rejected() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let id = env.register(
        TaxiTariff,
        (admin, Address::generate(&env), Address::generate(&env)),
    );
    let taxi = TaxiTariffClient::new(&env, &id);
    let stranger = Address::generate(&env);
    let fake = BytesN::from_array(&env, &[3; 32]);
    let other = BytesN::from_array(&env, &[4; 32]);
    // Auth is mocked only for this stranger, and not for this wasm. The host
    // must reject the call before the admin check.
    env.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &id,
            fn_name: "upgrade",
            args: (stranger.clone(), other).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    match taxi.try_upgrade(&stranger, &fake) {
        Err(Ok(err)) => assert_eq!(std::format!("{err:?}"), "Error(Context, InvalidAction)"),
        other => panic!("expected auth failure, got {other:?}"),
    }
}

#[test]
fn negative_tariff_is_rejected() {
    let env = Env::default();
    let (taxi, admin) = client(&env);
    assert_contract_err(
        taxi.try_set_tariff(&admin, &1, &1, &-1, &0, &0),
        Error::InvalidTariff,
    );
}
