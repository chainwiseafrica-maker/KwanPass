# Progress

State of `main` at `0eda6ba` on 29 Nov 2026, checked against the tree, `git log`, GitHub pull requests `#47` and `#34`, and a live read of the qns7 URLs. The handoff kit on this branch does not change product behaviour.

## Done

- Three contracts are in the Cargo workspace and export `upgrade` (admin-only). `contracts/kwanpass` is excluded in the root `Cargo.toml`. FareEngine no longer exports the old single-tap or unscoped top-up entry points (`3d9f8f1`, 29 Nov 2026). Live calls are `tap_seq`, `tap_batch`, and `top_up_ref`.
- Cap rule, `260e879` (29 Nov 2026): the tap that crosses the daily cap charges the remainder. A later bus or train tap that UTC day succeeds and charges 0. Tests: `cap_remainder_charges_the_rest_then_the_next_tap_is_free` (status Ok, charged 0, capped) and `daily_cap_partial_then_rejected` (the name says rejected; the assertion is a charged amount of 0). Taxi debits skip the cap (`taxi_debit_skips_the_daily_cap`, `7ac51ad`).
- Taxi debit needs a card owner and a one-time grant. `authorize_tap` is the holder. `bind_tap` is the admin, and only for an allowlisted driver. `stranger_signature_must_not_debit_a_card` and `ownerless_card_is_not_debitable_by_an_allowlisted_driver` pass (`7ac51ad`).
- Gateway relay allowlist is `policyFromConfig` in `services/gateway/src/policy.ts`. FareEngine: `tap_seq`, `tap_batch`, `owner_block_card`, `owner_withdraw`, `ops_set_card_blocked`, `ops_set_validator_active`. TaxiTariff: `pay_trip`, `authorize_tap` (`bind_tap` is not sponsored). Settlement: `withdraw`, `withdraw_amount`. `pay_trip` over 200,000 metres or 7,200 wait seconds is refused by the relay only.
- Anchor does SEP-24 deposit and withdraw. Withdraw runs only when the Paystack key starts with `sk_test_` (`services/anchor/src/cash.ts`). No real cedis.
- Passkey onboarding, Web NFC (`apps/web/src/nfc.ts`), and the Network sheet (`apps/web/src/pages/DemoControl.tsx`, button label Network) are on `main`. The sheet does not top up. Try it links to `/wallet`.
- `cargo test --workspace` on 29 Nov 2026: fare_engine 30 passed, settlement 11 passed, taxi_tariff 11 passed. `pnpm check` completed green on this branch the same day (typecheck, Vitest, eslint, Vite build). The Vite build warns that the Stellar SDK chunk is over 500 kB. That warning does not fail the command.
- Canonical Testnet ids are in `README.md` and `apps/web/public/kwanpass.staging.json`. On 29 Nov 2026, `https://kwanpass-web-stellar-qns7.onrender.com/kwanpass.staging.json` matched those ids. Gateway health at `https://kwanpass-gateway-qns7.onrender.com/api/health` returned `ok`, `relay`, `bind`, `issue`, `opsEnrol`, and `sep24` true, and the same `simSource` as the staging file. Health does not include contract ids.

## Current

Handoff kit only. Next unit is `docs/contracts/01-sync-and-redeploy.md` (`status: todo`). Do not start `02` until `01` is done or explicitly skipped in this file.

`pnpm check` is the local sensor. `pnpm check:e2e` exits 1 and does not run Playwright. See `tests/README.md`.

`cargo test` rewrites FareEngine files under `contracts/fare_engine/test_snapshots/` and the suite still passes. That diff was reverted and is not part of this branch. Do not commit it unless a contract change is the point of the unit.

## Decisions

- 2026-11-25 — KGHS is a Stellar asset contract, 7 decimals, `1 GHS = 10_000_000` stroops. FareEngine custodies the pool. Settlement pays out with `withdraw`. Taxi uses `settle_instant`. Time is `env.ledger().timestamp()`. The cap day is `timestamp / 86400` (`DAY_SECONDS` in `contracts/fare_engine/src/lib.rs`). Still true. The same day's note that a zero charge is rejected is not true. See 29 Nov.
- 2026-11-26 — The 20 GHS cap is bus and train only. Split defaults and the "priced at sync" rule for `tap_batch` match the code and the README. `contracts/kwanpass` stays in the tree and out of the workspace. The old reason (an rc SDK pin) is obsolete: the workspace pin is `soroban-sdk = "=30.0.0"`.
- 2026-11-29 — Cap remainder, then a free tap (`260e879`). This replaces the 25 Nov "rejected" sentence.
- 2026-11-29 — Public validator enrolment stays off unless `DEMO_VALIDATOR_ENROL=1` (`7ac51ad`, `services/gateway/src/main.ts`).
- 2026-11-29 — Removed FareEngine entry points (`3d9f8f1`). Callers use `tap_seq`, `tap_batch`, and `top_up_ref`.
- 2026-11-29 — GHS on fares and balances, KGHS on wallet, top-up, and transaction details (`0490a14`).
- 2026-11-29 — `upgrade` is admin-only on all three live contracts, with no timelock. Documenting that for the pilot is the default in `docs/contracts/02-contract-hardening.md`. A timelock needs the owner.

## Dead ends

None recorded on this branch. The same error twice gets written here, and work stops.

## Blocked

Nothing in `pnpm check` is red. The wasm size cap is CI-only (contracts job, 128 KiB) and was not re-run here. The Stellar CLI is not required for `pnpm check`.

Pull request `#47` is open and is the next unit, not a block on writing code. Redeploying qns7 waits on the owner. See Open questions.

## Open questions for the owner

- Who merges `#47` (`main` into `feat/render-deploy`, head was `0eda6ba`, base `0fd150e`) and who triggers the qns7 redeploy? The live staging JSON already matches the README ids. The unreleased delta is the withdraw receipt fix (`6689bfa`: `services/anchor/src/withdraw.ts`, `store.ts`, `withdraw.test.ts`, and `SEP24_DEPOSIT_INFO_GENERATOR_TYPE` in `render.anchor.yaml`). Recommendation: merge `#47` after `main` contains the commits you want on the demo, then redeploy the anchor from `feat/render-deploy`. Options: (1) merge and redeploy before 1 Dec, (2) redeploy only the anchor-biz service, (3) leave qns7 on `0fd150e` and demo from a local gateway. Deadline: a judge who withdraws on qns7 before the redeploy does not exercise the receipt fix.
- Pull request `#34` is a draft audit against `main` at `0080fad` (`audit/state-of-project` @ `24701e1`). Its stranger-debit PoC is the passing test `stranger_signature_must_not_debit_a_card` (`7ac51ad`). Its cap PoC `cap_remainder_must_not_sell_a_full_ride` failed because a second tap charged 3.00 of a 5.00 fare. `main` adopted that charge (`260e879`) and made the following tap free. The draft is stale. Recommendation: close it without merging. Options: close it, or keep it as a record and do not revive the branch. No deadline impact if it stays unmerged.
- The repo is private (`PLAN.md` §7). Making it public is the owner's decision before submission on Tue 1 Dec 2026 15:00 GMT.
- `.gitignore` ignores `AGENTS.md` and `.cursor/`, which this branch tracks with `git add -f`. Un-ignoring them is a one-line change outside this pull request's product scope. Recommendation: delete those two lines from `.gitignore` so the next agent does not need `-f`. Options: do it in a follow-up, or leave the force-add note in `AGENTS.md`. No deadline impact.

## Corrections to the 29 Nov audit brief

The brief said the live qns7 app lags `main` until `#47` merges, including contract ids. The ids already match. The code lag is the withdraw receipt fix only. The brief said both `#34` PoCs are fixed on `main`. The stranger debit is fixed. The cap PoC's expected behaviour was not adopted. The remainder charge is the rule.
