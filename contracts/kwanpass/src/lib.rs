#![no_std]
//! KwanPass — minimal pass-issuing contract skeleton.
//!
//! This is a starting point, not the product. Replace the rules here with the
//! real KwanPass logic, but keep the shape: `#[contract]` struct, `#[contractimpl]`
//! methods, typed errors, and tests in `test.rs` that prove each behaviour.

use soroban_sdk::{contract, contracterror, contractimpl, contracttype, panic_with_error, Address, Env};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyIssued = 1,
    NotFound = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pass {
    pub holder: Address,
    /// Ledger timestamp (seconds) after which the pass is invalid.
    pub expires_at: u64,
}

#[contracttype]
pub enum DataKey {
    Pass(Address),
}

#[contract]
pub struct KwanPass;

#[contractimpl]
impl KwanPass {
    /// Issue a pass to `holder`, valid until `expires_at`.
    /// The holder must authorize, so nobody can issue a pass to someone else.
    pub fn issue(env: Env, holder: Address, expires_at: u64) {
        holder.require_auth();

        let key = DataKey::Pass(holder.clone());
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::AlreadyIssued);
        }

        env.storage()
            .persistent()
            .set(&key, &Pass { holder, expires_at });
        env.storage().persistent().extend_ttl(&key, 100, 1000);
    }

    /// True only if a pass exists and has not expired.
    pub fn is_valid(env: Env, holder: Address) -> bool {
        match env.storage().persistent().get::<_, Pass>(&DataKey::Pass(holder)) {
            Some(pass) => env.ledger().timestamp() < pass.expires_at,
            None => false,
        }
    }

    /// Read a pass, or error if there is none.
    pub fn get(env: Env, holder: Address) -> Pass {
        env.storage()
            .persistent()
            .get(&DataKey::Pass(holder))
            .unwrap_or_else(|| panic_with_error!(&env, Error::NotFound))
    }

    /// Revoke a pass. The holder must authorize.
    pub fn revoke(env: Env, holder: Address) {
        holder.require_auth();
        env.storage().persistent().remove(&DataKey::Pass(holder));
    }
}

#[cfg(test)]
mod test;
