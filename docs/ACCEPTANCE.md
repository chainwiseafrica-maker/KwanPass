# Acceptance criteria

The live Testnet ids are the README table and `apps/web/public/kwanpass.staging.json`. Network passphrase `Test SDF Network ; September 2015`. RPC `https://soroban-testnet.stellar.org`.

`pnpm check` is the gate: Rust format and tests, TypeScript typecheck and Vitest, web eslint, package builds, and `node scripts/check-docs.mjs`. Re-run it for today's counts. On 30 Nov 2026 the contract suite was fare_engine 39, settlement 13, taxi_tariff 14.

## Contracts

- [x] Bus and train charge the configured fare, apply the 50% train discount inside the bus window, and never charge more than the remaining daily cap. Cap remainder then a free tap.
      Verify: `cargo test --workspace`
- [x] A taxi `quote` and `pay_trip` return the same stroop amount, a repeated `trip_hash` fails, and the driver can withdraw. A taxi does not reduce the daily cap.
      Verify: `cargo test --workspace`
- [x] Split weights that sum to at most 10,000 bps are accepted; leftover bps and dust go to the operator. A sum above 10,000 bps is rejected.
      Verify: `cargo test --workspace`
- [x] `tap_seq` and `tap_batch` are the fare entry points. `tap_batch` stops at 37. A repeated `client_seq` inside the six-day window does not charge again.
      Verify: `cargo test --workspace`
- [x] `top_up_ref` credits a payment ref once. `bind_card` attaches an owner. `authorize_tap` or `bind_tap` gates a taxi debit. `upgrade` is admin-only on all three live contracts.
      Verify: `cargo test --workspace` (`upgrade_is_admin_only`)
- [x] `stellar contract build` keeps each wasm under 128 KiB (CI contracts job).

## Web and wallet

- [x] `apps/web` is the passkey PWA. Routes include `/`, `/start`, `/card`, `/wallet`, `/validator`, `/driver`, `/ops`. The browser reads `kwanpass.staging.json` and never receives a signing seed.
      Verify: `pnpm --dir apps/web typecheck` and `pnpm --dir apps/web build`
- [x] A rider creates a passkey smart account, the gateway issues and binds a card, and top-up opens SEP-24 with Paystack test mode (no real cedis).
      Verify: `pnpm --filter @kwanpass/web test` and `pnpm --filter @kwanpass/gateway test`

## Gateway and anchor

- [x] `services/gateway` relays allowlisted calls, issues cards, and watches the pool for `top_up_ref` after a successful chain payment. `upgrade`, `bind_card`, and the removed entry points are not sponsored.
      Verify: `pnpm --filter @kwanpass/gateway test`
- [x] `services/anchor` runs SEP-24 deposit and withdraw with Paystack test mode. Withdraw is gated by `cashOutReady`.
      Verify: `pnpm --filter @kwanpass/anchor test`

## Offline taps and ops

- [x] A validator can queue taps and submit them with `tap_batch`. Ops reads fares, the split, and the event feed from Testnet.
      Verify: `cargo test --workspace` and `pnpm --dir apps/web test`

## Must not break

- [x] A blocked card, an unknown or inactive validator, a short balance, a non-admin config call, an unauthorized settle caller, and an unknown tariff each return a contract error.
      Verify: `cargo test --workspace`
- [x] Docs do not reintroduce the removed payment API package or the removed fare entry points outside the archive and `docs/contracts/`.
      Verify: `node scripts/check-docs.mjs`
