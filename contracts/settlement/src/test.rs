#![cfg(test)]

extern crate std;

use super::*;
use crate::test_token::{TestToken, TestTokenClient};
use soroban_sdk::{
    testutils::{storage::Persistent, Address as _, MockAuth, MockAuthInvoke},
    token::TokenClient,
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

fn trip(env: &Env, n: u32) -> BytesN<32> {
    let mut bytes = [0u8; 32];
    bytes[0] = (n >> 24) as u8;
    bytes[1] = (n >> 16) as u8;
    bytes[2] = (n >> 8) as u8;
    bytes[3] = n as u8;
    BytesN::from_array(env, &bytes)
}

struct World<'a> {
    env: &'a Env,
    client: SettlementClient<'a>,
    token: TokenClient<'a>,
    admin: Address,
    fare: Address,
    taxi: Address,
    operator: Address,
    driver: Address,
    union_addr: Address,
    platform: Address,
}

fn world(env: &Env) -> World<'_> {
    env.mock_all_auths();
    let admin = Address::generate(env);
    let fare = Address::generate(env);
    let taxi = Address::generate(env);
    let operator = Address::generate(env);
    let driver = Address::generate(env);
    let union_addr = Address::generate(env);
    let platform = Address::generate(env);
    let token_id = env.register(TestToken, (admin.clone(),));
    let settle_id = env.register(
        Settlement,
        (admin.clone(), token_id.clone(), platform.clone()),
    );
    let client = SettlementClient::new(env, &settle_id);
    client.set_callers(&admin, &fare, &taxi);
    client.set_union(&admin, &union_addr);
    TestTokenClient::new(env, &token_id).mint(&settle_id, &10_000_000_000_000_i128);
    World {
        env,
        client,
        token: TokenClient::new(env, &token_id),
        admin,
        fare,
        taxi,
        operator,
        driver,
        union_addr,
        platform,
    }
}

fn assert_parts(
    world: &World,
    amount: i128,
    operator_bps: i128,
    driver_bps: i128,
    union_bps: i128,
    platform_bps: i128,
    hash: u32,
) {
    let before = [
        world.client.pending(&world.operator),
        world.client.pending(&world.driver),
        world.client.pending(&world.union_addr),
        world.client.pending(&world.platform),
    ];
    world.client.settle_instant(
        &world.taxi,
        &world.operator,
        &world.driver,
        &amount,
        &trip(&world.env, hash),
    );
    let delta = [
        world.client.pending(&world.operator) - before[0],
        world.client.pending(&world.driver) - before[1],
        world.client.pending(&world.union_addr) - before[2],
        world.client.pending(&world.platform) - before[3],
    ];
    assert_eq!(delta[0] + delta[1] + delta[2] + delta[3], amount);
    assert_eq!(delta[1], amount * driver_bps / BPS_SCALE);
    assert_eq!(delta[2], amount * union_bps / BPS_SCALE);
    assert_eq!(delta[3], amount * platform_bps / BPS_SCALE);
    assert_eq!(delta[0], amount - delta[1] - delta[2] - delta[3]);
    let floor_operator = amount * operator_bps / BPS_SCALE;
    assert!(delta[0] >= floor_operator);
}

#[test]
fn odd_amounts_sum_across_both_splits() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &9000, &0, &100, &150);
    let amounts = [
        1_i128,
        2,
        3,
        7,
        9,
        10,
        99,
        100,
        9_999,
        10_000,
        10_001,
        50_000_000,
        80_000_001,
        123_456_789,
    ];
    for (index, amount) in amounts.iter().enumerate() {
        assert_parts(&world, *amount, 9000, 0, 100, 150, index as u32);
    }

    world
        .client
        .set_split(&world.admin, &world.operator, &0, &9750, &100, &150);
    for (index, amount) in amounts.iter().enumerate() {
        assert_parts(&world, *amount, 0, 9750, 100, 150, 100 + index as u32);
    }

    world
        .client
        .set_split(&world.admin, &world.operator, &3333, &3333, &1667, &1667);
    for (index, amount) in [1_i128, 3, 10_001, 99_999].iter().enumerate() {
        assert_parts(&world, *amount, 3333, 3333, 1667, 1667, 200 + index as u32);
    }
}

#[test]
fn accrual_matches_instant_when_driver_share_is_zero() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &9000, &0, &100, &150);
    world
        .client
        .record_operator_accrual(&world.fare, &world.operator, &80_000_001);
    let operator = world.client.pending(&world.operator);
    let driver = world.client.pending(&world.driver);
    let union_share = world.client.pending(&world.union_addr);
    let platform = world.client.pending(&world.platform);
    assert_eq!(driver, 0);
    assert_eq!(operator + driver + union_share + platform, 80_000_001);
}

#[test]
fn split_above_10_000_is_rejected() {
    let env = Env::default();
    let world = world(&env);
    assert_contract_err(
        world
            .client
            .try_set_split(&world.admin, &world.operator, &10_000, &1, &0, &0),
        Error::SplitMismatch,
    );
    assert_contract_err(
        world
            .client
            .try_set_split(&world.admin, &world.operator, &9000, &1000, &100, &150),
        Error::SplitMismatch,
    );
}

#[test]
fn bus_split_pays_the_unallocated_share_to_the_operator() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &9000, &0, &100, &150);
    world
        .client
        .record_operator_accrual(&world.fare, &world.operator, &50_000_000);
    assert_eq!(world.client.pending(&world.driver), 0);
    assert_eq!(world.client.pending(&world.union_addr), 500_000);
    assert_eq!(world.client.pending(&world.platform), 750_000);
    assert_eq!(world.client.pending(&world.operator), 48_750_000);
    let stored = world.client.get_split(&world.operator);
    assert_eq!(stored.operator_bps, 9_000);
    assert_eq!(stored.driver_bps, 0);
}

#[test]
fn non_admin_cannot_set_split() {
    let env = Env::default();
    let world = world(&env);
    let stranger = Address::generate(&env);
    assert_contract_err(
        world
            .client
            .try_set_split(&stranger, &world.operator, &9000, &0, &100, &150),
        Error::Unauthorized,
    );
}

#[test]
fn unauthorized_caller_cannot_settle() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &9000, &0, &100, &150);
    let stranger = Address::generate(&env);
    assert_contract_err(
        world.client.try_settle_instant(
            &stranger,
            &world.operator,
            &world.driver,
            &10,
            &trip(&env, 1),
        ),
        Error::Unauthorized,
    );
    assert_contract_err(
        world
            .client
            .try_record_operator_accrual(&stranger, &world.operator, &10),
        Error::Unauthorized,
    );
}

#[test]
fn accrual_rejects_a_driver_share() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &0, &9750, &100, &150);
    assert_contract_err(
        world
            .client
            .try_record_operator_accrual(&world.fare, &world.operator, &100),
        Error::DriverShareNotAllowed,
    );
}

#[test]
fn replayed_trip_hash_is_rejected() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &0, &9750, &100, &150);
    let hash = trip(&env, 7);
    world
        .client
        .settle_instant(&world.taxi, &world.operator, &world.driver, &100, &hash);
    let pending = world.client.pending(&world.driver);
    assert_contract_err(
        world
            .client
            .try_settle_instant(&world.taxi, &world.operator, &world.driver, &100, &hash),
        Error::Replay,
    );
    assert_eq!(world.client.pending(&world.driver), pending);
}

#[test]
fn withdraw_zeroes_pending_and_transfers_kghs() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &9000, &0, &100, &150);
    world
        .client
        .record_operator_accrual(&world.fare, &world.operator, &50_000_000);
    let operator_due = world.client.pending(&world.operator);
    let union_due = world.client.pending(&world.union_addr);
    let platform_due = world.client.pending(&world.platform);
    assert_eq!(operator_due + union_due + platform_due, 50_000_000);
    assert!(operator_due > 0 && union_due > 0 && platform_due > 0);

    let settle_before = world.token.balance(&world.client.address);
    assert_eq!(world.client.withdraw(&world.operator), operator_due);
    assert_eq!(world.client.pending(&world.operator), 0);
    assert_eq!(world.token.balance(&world.operator), operator_due);
    assert_eq!(
        world.token.balance(&world.client.address),
        settle_before - operator_due
    );

    assert_eq!(world.client.withdraw(&world.union_addr), union_due);
    assert_eq!(world.client.withdraw(&world.platform), platform_due);
    assert_eq!(world.client.pending(&world.union_addr), 0);
    assert_eq!(world.client.pending(&world.platform), 0);
    assert_eq!(world.token.balance(&world.union_addr), union_due);
    assert_eq!(world.token.balance(&world.platform), platform_due);

    assert_contract_err(
        world.client.try_withdraw(&world.operator),
        Error::NothingToWithdraw,
    );
}

#[test]
fn withdraw_amount_leaves_the_rest_of_the_pending_balance() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &9000, &0, &100, &150);
    world
        .client
        .record_operator_accrual(&world.fare, &world.operator, &50_000_000);
    let due = world.client.pending(&world.operator);
    let part = due / 2;
    assert!(part > 0 && part < due);
    assert_eq!(world.client.withdraw_amount(&world.operator, &part), part);
    assert_eq!(world.client.pending(&world.operator), due - part);
    assert_eq!(world.token.balance(&world.operator), part);
    assert_contract_err(
        world
            .client
            .try_withdraw_amount(&world.operator, &(due - part + 1)),
        Error::NothingToWithdraw,
    );
    assert_contract_err(
        world.client.try_withdraw_amount(&world.operator, &0),
        Error::InvalidAmount,
    );
}

#[test]
fn pending_balance_ttl_is_extended() {
    let env = Env::default();
    let world = world(&env);
    world
        .client
        .set_split(&world.admin, &world.operator, &9000, &0, &100, &150);
    world
        .client
        .record_operator_accrual(&world.fare, &world.operator, &50_000_000);
    let operator = world.operator.clone();
    env.as_contract(&world.client.address, || {
        let ttl = env
            .storage()
            .persistent()
            .get_ttl(&DataKey::Pending(operator));
        assert!(ttl >= PERSISTENT_THRESHOLD);
    });
    let _ = world.client.pending(&world.operator);
    env.as_contract(&world.client.address, || {
        let ttl = env
            .storage()
            .persistent()
            .get_ttl(&DataKey::Pending(world.operator.clone()));
        assert!(ttl >= PERSISTENT_THRESHOLD);
    });
}

#[test]
fn upgrade_is_admin_only() {
    let env = Env::default();
    let world = world(&env);
    let fake = BytesN::from_array(&env, &[9; 32]);
    assert_contract_err(
        world.client.try_upgrade(&world.driver, &fake),
        Error::Unauthorized,
    );
}

#[test]
fn upgrade_stranger_auth_is_rejected() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let id = env.register(
        Settlement,
        (admin, Address::generate(&env), Address::generate(&env)),
    );
    let client = SettlementClient::new(&env, &id);
    let stranger = Address::generate(&env);
    let fake = BytesN::from_array(&env, &[3; 32]);
    let other = BytesN::from_array(&env, &[4; 32]);
    env.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &id,
            fn_name: "upgrade",
            args: (stranger.clone(), other).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    match client.try_upgrade(&stranger, &fake) {
        Err(Ok(err)) => assert_eq!(std::format!("{err:?}"), "Error(Context, InvalidAction)"),
        other => panic!("expected auth failure, got {other:?}"),
    }
}
