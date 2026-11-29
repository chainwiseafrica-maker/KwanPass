# Progress

State of `main` at `cfd794a` on 29 Nov 2026 (merge of pull request `#49`). The live id check is on this branch. The Testnet drive in contract `01` is still the lead's.

Status lines below carry a date and a `verify with:` command. The lead updates the line when the fact changes.

## Done

- Three contracts are in the Cargo workspace and export `upgrade` (admin-only). `contracts/kwanpass` is excluded in the root `Cargo.toml`. FareEngine no longer exports the old single-tap or unscoped top-up entry points (`3d9f8f1`, 29 Nov 2026). Live calls are `tap_seq`, `tap_batch`, and `top_up_ref`.
- Cap rule, `260e879` (29 Nov 2026): the tap that crosses the daily cap charges the remainder. A later bus or train tap that UTC day succeeds and charges 0. Tests: `cap_remainder_charges_the_rest_then_the_next_tap_is_free` (status Ok, charged 0, capped) and `daily_cap_partial_then_rejected` (the name says rejected; the assertion is a charged amount of 0). Taxi debits skip the cap (`taxi_debit_skips_the_daily_cap`, `7ac51ad`).
- Taxi debit needs a card owner and a one-time grant. `authorize_tap` is the holder. `bind_tap` is the admin, and only for an allowlisted driver. `stranger_signature_must_not_debit_a_card` and `ownerless_card_is_not_debitable_by_an_allowlisted_driver` pass (`7ac51ad`).
- Gateway relay allowlist is `policyFromConfig` in `services/gateway/src/policy.ts`. FareEngine: `tap_seq`, `tap_batch`, `owner_block_card`, `owner_withdraw`, `ops_set_card_blocked`, `ops_set_validator_active`. TaxiTariff: `pay_trip`, `authorize_tap` (`bind_tap` is not sponsored). Settlement: `withdraw`, `withdraw_amount`. `pay_trip` over 200,000 metres or 7,200 wait seconds is refused by the relay only.
- Anchor does SEP-24 deposit and withdraw. `cashOutReady` in `services/anchor/src/cash.ts` allows the withdraw leg only when the Paystack key starts with `sk_test_` and `ISSUER_SECRET` matches `^S[A-Z2-7]{55}$`. No real cedis. Verify with: that function. Date checked: 29 Nov 2026.
- Passkey onboarding, Web NFC (`apps/web/src/nfc.ts`), and the Network sheet (`apps/web/src/pages/DemoControl.tsx`, button label Network) are on `main`. The sheet does not top up. Try it links to `/wallet`.
- `cargo test --workspace` on 29 Nov 2026: fare_engine 30 passed, settlement 11 passed, taxi_tariff 11 passed. `pnpm check` completed green on this branch the same day (typecheck, Vitest, eslint, Vite build). The Vite build warns that the Stellar SDK chunk is over 500 kB. That warning does not fail the command.
- Canonical Testnet ids are in `README.md` and `apps/web/public/kwanpass.staging.json`. On 29 Nov 2026, `pnpm check:live` exited 0: the qns7 `kwanpass.staging.json` matched the README Canonical Testnet table (FareEngine `CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR`). Verify with: `pnpm check:live`. The offline fixture `v1 fare engine id is a mismatch` fails when every id is treated as equal (`0 !== 1`) and passes for v1 id `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW`. `pnpm check` does not run this command.

## Current

Live id check is in. Next unit is still `docs/contracts/01-sync-and-redeploy.md` (`status: todo`) because the Testnet top-up, tap, taxi, and withdraw hashes are not recorded. The lead does that drive. Agents do not. Skip `docs/contracts/_TEMPLATE.md` (`status: template`). Do not start `02` until `01` is done or explicitly skipped in this file.

`pnpm check` is the offline local sensor. `pnpm check:live` is the qns7 id comparison and is not part of it. `pnpm check:e2e` exits 1 and does not run Playwright. See `tests/README.md`.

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

Pull request `#47` is merged, not a block on writing code. Date: 29 Nov 2026 09:13:44 GMT. Merge commit `f8bd0fc98e90ed1f48f439e3e6d35a6838c16fc2` into `feat/render-deploy`. Verify with: `gh pr view 47 --repo dr-winner/KwanPass --json state,mergedAt,mergeCommit`. The qns7 anchor-biz deploy `dep-dc5upig473hc73b58aug` and web deploy `dep-dc5upig473hc73b58b70` went live green at 09:14 Accra (GMT). The gateway and the anchor platform were not redeployed and were healthy. Verify with: those Render deploy ids. Agents do the id check and the Testnet drive. They do not redeploy.

## Open questions for the owner

Dr Winner decides only: making the repo public, the buildathon submission or any public post under his name, mainnet or real funds, changing the core idea or track, spending real money, private keys not provided for Testnet, and irreversible repo actions (force-push of shared history, deleting repos). Everything else that can be reversed is the lead's decision.

The repo is still private (`PLAN.md` §7). Making it public is his, before the internal freeze on Tue 1 Dec 2026 15:00 GMT.

## For the lead (Stella Hack)

- `#47` is merged. Date: 29 Nov 2026 09:13:44 GMT. Merge commit `f8bd0fc98e90ed1f48f439e3e6d35a6838c16fc2` into `feat/render-deploy`. Verify with: `gh pr view 47 --repo dr-winner/KwanPass --json state,mergedAt,mergeCommit`. It carried the withdraw receipt fix (`6689bfa`) and did not change contract ids. Anchor-biz `dep-dc5upig473hc73b58aug` and web `dep-dc5upig473hc73b58b70` went live green at 09:14 Accra. Gateway and anchor platform were unchanged and healthy. Verify with: those deploy ids. No further redeploy is asked for in contract `01`.
- `#34` is a draft audit against `main` at `0080fad` (`audit/state-of-project` @ `24701e1`). Its stranger-debit PoC is the passing test `stranger_signature_must_not_debit_a_card` (`7ac51ad`). Its cap PoC `cap_remainder_must_not_sell_a_full_ride` failed because a second tap charged 3.00 of a 5.00 fare. `main` adopted that charge (`260e879`) and made the following tap free. The draft is stale. Recommendation: close it without merging. Options: close it, or leave it unmerged as a record. No deadline impact if it stays unmerged. Verify with: `gh pr view 34 --repo dr-winner/KwanPass --json state,isDraft`. Date checked: 29 Nov 2026.

## Corrections to the 29 Nov audit brief

The brief said the live qns7 app lags `main` until `#47` merges, including contract ids. The ids already matched before the merge. `#47` then merged at 09:13:44 GMT and the web and anchor-biz deploys went live at 09:14 Accra. The brief said both `#34` PoCs are fixed on `main`. The stranger debit is fixed. The cap PoC's expected behaviour was not adopted. The remainder charge is the rule.
