use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    Address, Env,
};

fn setup() -> (Env, KwanPassClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(KwanPass, ());
    let client = KwanPassClient::new(&env, &contract_id);
    let holder = Address::generate(&env);
    (env, client, holder)
}

#[test]
fn issues_and_reads_a_pass() {
    let (_env, client, holder) = setup();

    client.issue(&holder, &1_000);

    assert!(client.is_valid(&holder));
    assert_eq!(client.get(&holder).expires_at, 1_000);
}

#[test]
fn unknown_holder_is_invalid() {
    let (env, client, _holder) = setup();
    let stranger = Address::generate(&env);

    assert!(!client.is_valid(&stranger));
}

#[test]
fn expired_pass_is_invalid() {
    let (env, client, holder) = setup();
    client.issue(&holder, &100);

    env.ledger().set_timestamp(101);

    assert!(!client.is_valid(&holder));
}

#[test]
#[should_panic]
fn issuing_twice_fails() {
    let (_env, client, holder) = setup();

    client.issue(&holder, &1_000);
    client.issue(&holder, &2_000);
}

#[test]
fn revoke_invalidates_the_pass() {
    let (_env, client, holder) = setup();

    client.issue(&holder, &1_000);
    client.revoke(&holder);

    assert!(!client.is_valid(&holder));
}
