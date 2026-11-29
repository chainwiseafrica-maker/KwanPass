# Security and hardening

## Overview

KwanPass holds a Testnet KGHS pool in FareEngine. The attacker who matters is anyone who can call the public RPC or the public gateway. Auth is `require_auth` plus an allowlist on the relay. Admin `upgrade` has no timelock. Paystack stays in test mode. Mainnet and real cedis are out of scope.

## When to use

Use this when you add or change an entry point, a relay function, a signer, a TTL, an amount, or an error that might echo a secret. Use it when you review a contract diff. Read `docs/AUDIT.md` and `contracts/RULES.md` first. The full threat note in `docs/SECURITY.md` is stale until contract `03` rewrites it. The code wins.

## Process

1. List the entry points you touched. For each, write who signs, what storage changes, and which token moves.
2. Check `require_auth` before the write. Admin paths use `require_admin`. `debit_for_taxi` accepts only the stored taxi contract. Settlement accepts only the stored FareEngine or TaxiTariff.
3. Check the relay. `policyFromConfig` in `services/gateway/src/policy.ts` is the fee allowlist. A function can be correct on-chain and still be a bug if the relay starts sponsoring it. `bind_tap` is not sponsored. `authorize_tap` is.
4. Check amounts with `checked_*` in stroops. Taxi metres and wait must stay inside 200_000 and 7_200 on both the contract and the relay.
5. Check TTL. Instance data lives about 7 ledger-days and only a committed transaction bumps it. Persistent `PayRef` and `Split` are not bumped on read. Temporary `TapSeen` lasts 6 ledger-days and a read must not extend it.
6. Check failures. Gateway 502 bodies stay on the fixed string unless the upstream text contains `Error(Contract|Auth|Context, …)`. Logs redact `S[A-Z2-7]{55}`. `cashOutReady` is true only for an `sk_test_` Paystack key and a matching issuer seed.
7. Add the test that fails if the check is removed. Run it red, then green.

Do not "fix" a finding by redeploying. The wasm at the README ids still matches the hash published at 06:33 UTC on 29 Nov 2026. An upgrade is a lead decision.

## Common rationalizations

- "Too small to test." Auth and TTL bugs are one `if` wide. `upgrade_is_admin_only` and `tap_seen_does_not_live_forever` are the pattern.
- "It should pass now." Run the test with the guard commented out once, watch it fail, and restore the guard. A test that was never red does not pin the check.
- "I'll add tests later." A hardening unit without a red test is how the ceiling lived only on the relay. Contract `02` put it on `load_fare` with `pay_trip_rejects_metres_or_wait_above_the_relay_cap`.
- "The UI does not call that function." The RPC does. `owner_withdraw` works on a blocked card even though the landing page says a block stops the fare.
- "Testnet means the key does not matter." The admin address is in `kwanpass.staging.json`, and the gateway holds `ADMIN_SECRET` to bind cards. A leaked testnet admin still replaces the wasm.

## Red flags

- A new public function with no `require_auth`.
- `tap_batch` remembering a `client_seq` before `charge_tap` succeeds, copied into a new path.
- A `TapGrant` with no ceiling, treated as a signed fare.
- Logging or returning `POOL_SECRET`, `ADMIN_SECRET`, `ISSUER_SECRET`, or a Channels key.
- Any mainnet passphrase, Friendbot on a public network, or a live Paystack key (`sk_live_`).

## Verification

The new test fails when the guard is absent and passes when it is present. `cargo test --workspace` and `pnpm check` are green. `docs/AUDIT.md` either gains the finding with `file:line` or says which finding the change closes. No secret appears in `git diff`.
