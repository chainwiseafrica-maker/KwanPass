//! SEP-41 stand-in used by tests. Production uses the KGHS Stellar Asset Contract.
#![cfg(any(test, feature = "testutils"))]

use soroban_sdk::{
    contract, contractimpl, contracttype, token::TokenInterface, Address, Env, MuxedAddress, String,
};

#[contract]
pub struct TestToken;

#[contracttype]
enum Key {
    Admin,
    Bal(Address),
}

fn read_bal(env: &Env, id: &Address) -> i128 {
    env.storage()
        .persistent()
        .get(&Key::Bal(id.clone()))
        .unwrap_or(0)
}

fn write_bal(env: &Env, id: &Address, amount: i128) {
    env.storage()
        .persistent()
        .set(&Key::Bal(id.clone()), &amount);
}

#[contractimpl]
impl TestToken {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
    }

    pub fn mint(env: Env, to: Address, amount: i128) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        if amount <= 0 {
            panic!("mint amount must be positive");
        }
        let next = read_bal(&env, &to)
            .checked_add(amount)
            .expect("mint overflow");
        write_bal(&env, &to, next);
    }
}

#[contractimpl(contracttrait)]
impl TokenInterface for TestToken {
    fn allowance(_env: Env, _from: Address, _spender: Address) -> i128 {
        0
    }

    fn approve(
        _env: Env,
        _from: Address,
        _spender: Address,
        _amount: i128,
        _live_until_ledger: u32,
    ) {
        panic!("allowance is not used");
    }

    fn balance(env: Env, id: Address) -> i128 {
        read_bal(&env, &id)
    }

    fn transfer(env: Env, from: Address, to_muxed: MuxedAddress, amount: i128) {
        from.require_auth();
        if amount <= 0 {
            panic!("transfer amount must be positive");
        }
        let to = to_muxed.address();
        let from_bal = read_bal(&env, &from);
        if from_bal < amount {
            panic!("insufficient token balance");
        }
        write_bal(&env, &from, from_bal - amount);
        let to_bal = read_bal(&env, &to)
            .checked_add(amount)
            .expect("transfer overflow");
        write_bal(&env, &to, to_bal);
    }

    fn transfer_from(_env: Env, _spender: Address, _from: Address, _to: Address, _amount: i128) {
        panic!("transfer_from is not used");
    }

    fn burn(_env: Env, _from: Address, _amount: i128) {
        panic!("burn is not used");
    }

    fn burn_from(_env: Env, _spender: Address, _from: Address, _amount: i128) {
        panic!("burn_from is not used");
    }

    fn decimals(_env: Env) -> u32 {
        7
    }

    fn name(env: Env) -> String {
        String::from_str(&env, "Test KGHS")
    }

    fn symbol(env: Env) -> String {
        String::from_str(&env, "KGHS")
    }
}
