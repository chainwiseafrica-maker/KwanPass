# Progress

State of `main` at `b4bf3e5` on 29 Nov 2026 (merge of pull request `#51`, which brought contract `02` onto `main`). The live id check is on `main`. The Testnet drive in contract `01` is still the lead's. No redeploy, and no contract id change. On 29 Nov 2026 the check steps in `docs/AUDIT.md` were green on this tree: format, `cargo test` (33 + 13 + 14), typecheck, Vitest, eslint, and the Vite build. The Vite build still warns that the Stellar SDK chunk is over 500 kB (`stellar-sdk-DOVIYDAg.js`, 828.17 kB). That warning does not fail the command. Live wasm hashes at ledger `5992373` still match the README line from `e046d64` (06:33 UTC), which is before the contract `02` commits.

Status lines below carry a date and a `verify with:` command. The lead updates the line when the fact changes.

## Done

- Three contracts are in the Cargo workspace and export `upgrade` (admin-only). `contracts/kwanpass` is excluded in the root `Cargo.toml`. FareEngine no longer exports the old single-tap or unscoped top-up entry points (`3d9f8f1`, 29 Nov 2026). Live calls are `tap_seq`, `tap_batch`, and `top_up_ref`.
- Cap rule, `260e879` (29 Nov 2026): the tap that crosses the daily cap charges the remainder. A later bus or train tap that UTC day succeeds and charges 0. Tests: `cap_remainder_charges_the_rest_then_the_next_tap_is_free` (status Ok, charged 0, capped) and `daily_cap_partial_then_rejected` (the name says rejected; the assertion is a charged amount of 0). Taxi debits skip the cap (`taxi_debit_skips_the_daily_cap`, `7ac51ad`).
- Taxi debit needs a card owner and a one-time grant. `authorize_tap` is the holder. `bind_tap` is the admin, and only for an allowlisted driver. `stranger_signature_must_not_debit_a_card` and `ownerless_card_is_not_debitable_by_an_allowlisted_driver` pass (`7ac51ad`).
- Gateway relay allowlist is `policyFromConfig` in `services/gateway/src/policy.ts`. FareEngine: `tap_seq`, `tap_batch`, `owner_block_card`, `owner_withdraw`, `ops_set_card_blocked`, `ops_set_validator_active`. TaxiTariff: `pay_trip`, `authorize_tap` (`bind_tap` is not sponsored). Settlement: `withdraw`, `withdraw_amount`. `pay_trip` over 200,000 metres or 7,200 wait seconds is refused by the relay and, on this branch, by TaxiTariff (`fd3c6bc`). The live wasm still has only the relay check.
- Anchor does SEP-24 deposit and withdraw. `cashOutReady` in `services/anchor/src/cash.ts` allows the withdraw leg only when the Paystack key starts with `sk_test_` and `ISSUER_SECRET` matches `^S[A-Z2-7]{55}$`. No real cedis. Verify with: that function. Date checked: 29 Nov 2026.
- Passkey onboarding, Web NFC (`apps/web/src/nfc.ts`), and the Network sheet (`apps/web/src/pages/DemoControl.tsx`, button label Network) are on `main`. The sheet does not top up. Try it links to `/wallet`.
- `cargo test --workspace` on 29 Nov 2026 at `b4bf3e5`: fare_engine 33 passed, settlement 13 passed, taxi_tariff 14 passed. Format, typecheck, Vitest (clients 41, anchor 34, gateway 39, web 52), eslint, and the Vite build were green the same day. The Vite build warns that the Stellar SDK chunk is over 500 kB. That warning does not fail the command. `cargo test` rewrote snapshots; they were restored and not committed.
- Canonical Testnet ids are in `README.md` and `apps/web/public/kwanpass.staging.json`. On 29 Nov 2026, `pnpm check:live` exited 0: the qns7 `kwanpass.staging.json` matched the README Canonical Testnet table (FareEngine `CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR`). Verify with: `pnpm check:live`. The offline fixture `v1 fare engine id is a mismatch` fails when every id is treated as equal (`0 !== 1`) and passes for v1 id `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW`. `pnpm check` does not run this command.
- Contract `02`, taxi ceiling (`fd3c6bc`, 29 Nov 2026). `quote` and `pay_trip` above 200_000 metres or 7_200 wait seconds return `InvalidAmount` and do not debit. Test: `pay_trip_rejects_metres_or_wait_above_the_relay_cap`. The live README ids do not have this until a later redeploy.
- Contract `02`, replay bound (`d3f8028`, 29 Nov 2026). `TapSeen` is temporary for `REPLAY_LEDGERS` (6 × 17_280). A read does not extend it. Test: `tap_seen_does_not_live_forever`. `PayRef` was put back on persistent storage after review: `pay_ref_dedups_past_the_replay_window`. `top_up_ref_credits_once_per_payment_ref` still passes. `duplicate_client_seq_never_double_charges` stayed green. `balance_spent_and_tap_seen_live_for_thirty_days` was renamed to `balance_and_spent_live_for_thirty_days`, and its snapshot file was removed. Other snapshot JSON was not committed. `cargo test` rewrites sequence numbers in those files, and the suite does not compare them.
- Contract `02`, upgrade tests (`b2fc389`, 29 Nov 2026). `upgrade_is_admin_only` on TaxiTariff and Settlement. No timelock.
- Contract `02`, gateway 502 (`c4c4693`, 29 Nov 2026). The response is `Upstream request failed.` when the upstream text has no whitelisted token, and only `Error(Contract|Auth|Context, …)` when it does. The test fixture is a real 56-character seed (`S` plus 55 characters in `A-Z2-7`), which the log redact matches. An earlier note that the fixture was 57 characters and missed the redact was wrong.
- Blocked-card withdraw (29 Nov 2026, this branch). `owner_withdraw` returns `CardBlocked` after `ops_set_card_blocked` or `owner_block_card`. `owner_set_recovery` is the owner, and it is rejected while the card is blocked. `ops_refund` (ops or admin) pays only the stored recovery address, zeroes the balance, emits `CardRefund`, and does not pay twice. A missing recovery address is `NotRegistered` (code 9). An open card's `owner_withdraw` is unchanged. Tests: `blocked_owner_withdraw_is_refused`, `unblocked_owner_withdraw_still_pays_the_chosen_address`, `recovery_address_requires_the_owner_and_is_rejected_while_blocked`, `ops_refund_pays_the_prebound_recovery_once`, `admin_refund_pays_the_prebound_recovery`, `refund_without_a_recovery_address_is_refused`, `owner_blocks_a_lost_card_and_cannot_withdraw`. `cargo test --workspace` on this branch: fare_engine 39 passed, settlement 13 passed, taxi_tariff 14 passed. The live Testnet wasm is not upgraded.

## Current

H1 is closed in source on this branch. A blocked card's owner cannot `owner_withdraw`. Ops or the admin refunds the whole balance only to a recovery address the owner stored before the block. The live Testnet wasm is not upgraded. The README FareEngine id still runs the hash from 06:33 UTC on 29 Nov 2026, which still pays `owner_withdraw` on a blocked card. This branch does not redeploy.

Next product unit on `main` is still `docs/contracts/01-sync-and-redeploy.md` (`status: todo`) because the Testnet top-up, tap, taxi, and withdraw hashes are not recorded. The lead does that drive. Agents do not. Skip `docs/contracts/_TEMPLATE.md` (`status: template`).

Contract `02` is `status: done` and its commits are on `main` via `#51`. `01`'s Testnet drive was not done here and was not marked skipped. Do not treat `02` as a reason to redeploy. Soroban RPC at ledger `5992373` still returns the README wasm hashes from 06:33 UTC.

`docs/architecture.md` now says `load_fare` enforces the taxi ceiling and that `tap_batch` stops at 37. The same page notes the live wasm hash is older. `README.md`, `docs/DECISIONS.md`, and `docs/SECURITY.md` are still for `docs/contracts/03-docs-truth.md`.

`pnpm check` is the offline local sensor. `pnpm check:live` is the qns7 id comparison and is not part of it. `pnpm check:e2e` exits 1 and does not run Playwright. See `tests/README.md`.

`cargo test` rewrites files under `contracts/fare_engine/test_snapshots/` and now also touches taxi and settlement snapshots. The suite still passes. That diff was reverted and is not part of this branch. Do not commit it unless a contract change is the point of the unit. The replay-key change is the point of `d3f8028`, and the snapshot rewrite was still left out because it mixes the new TTL with nondeterministic `next_seq` values.

## Decisions

- 2026-11-25 — KGHS is a Stellar asset contract, 7 decimals, `1 GHS = 10_000_000` stroops. FareEngine custodies the pool. Settlement pays out with `withdraw`. Taxi uses `settle_instant`. Time is `env.ledger().timestamp()`. The cap day is `timestamp / 86400` (`DAY_SECONDS` in `contracts/fare_engine/src/lib.rs`). Still true. The same day's note that a zero charge is rejected is not true. See 29 Nov.
- 2026-11-26 — The 20 GHS cap is bus and train only. Split defaults and the "priced at sync" rule for `tap_batch` match the code and the README. `contracts/kwanpass` stays in the tree and out of the workspace. The old reason (an rc SDK pin) is obsolete: the workspace pin is `soroban-sdk = "=30.0.0"`.
- 2026-11-29 — Cap remainder, then a free tap (`260e879`). This replaces the 25 Nov "rejected" sentence.
- 2026-11-29 — Public validator enrolment stays off unless `DEMO_VALIDATOR_ENROL=1` (`7ac51ad`, `services/gateway/src/main.ts`).
- 2026-11-29 — Removed FareEngine entry points (`3d9f8f1`). Callers use `tap_seq`, `tap_batch`, and `top_up_ref`.
- 2026-11-29 — GHS on fares and balances, KGHS on wallet, top-up, and transaction details (`0490a14`).
- 2026-11-29 — `upgrade` is admin-only on all three live contracts, with no timelock. Documenting that for the pilot is the default in `docs/contracts/02-contract-hardening.md`. A timelock needs the owner.
- 2026-11-29 — On-chain taxi ceilings match the relay: 200_000 metres and 7_200 wait seconds. No tighter number. The error is `InvalidAmount` (code 4), which the client already maps. A new error code would need a client regen, which contract `02` forbids. Live ids are unchanged.
- 2026-11-29 — `TapSeen` lives `REPLAY_LEDGERS` = 6 × 17_280 ledgers (about six days at a 5-second ledger) in temporary storage. A read does not extend it. Inside the window a repeated `client_seq` does not charge. Past the window the same `client_seq` can charge again. The window is shorter than the 7-day instance TTL. `PayRef` stays persistent. Each ref is one real transfer, so the unbounded-storage concern is weak, and a temporary key would double-credit after the window. A read of `PayRef` does not extend its TTL. `pay_ref_dedups_past_the_replay_window` checks a repeat at `2 * REPLAY_LEDGERS`.
- 2026-11-29 — Upgrade stays one admin call, no timelock. Trade-off, left for the lead: a timelock stops a stolen admin key from replacing wasm immediately, and it also delays a fix during the pilot. The contract says not to start a timelock unless the owner picks it. `upgrade_from_a_single_call_is_rejected` was not added. Sensor check, not left in the tree: with `require_admin` skipped in TaxiTariff `upgrade`, `upgrade_is_admin_only` failed (`Error(Context, InvalidAction)` instead of `Unauthorized`). The guard was restored and the test passed.
- 2026-11-29 — Gateway 502 message is `Upstream request failed.` unless the upstream text contains `Error(Contract|Auth|Context, …)`. Then the message is only that token, so `explainError` can still map it. The log still redacts `S[A-Z2-7]{55}`. The test seed is 56 characters and matches that redact. The response does not include the rest of the upstream text.
- 2026-11-29 — The over-ceiling taxi error stays `InvalidAmount` (code 4), the same code as a non-positive fare. `apps/web` has no `errors.ts`. It calls `explainError` from `packages/kwanpass-clients/src/errors.ts`. That function cannot map only the ceiling case without a new contract code, so the sentence was not changed. On scope `payment`, code 4 is the fare-engine cap sentence because that map is applied last.
- 2026-11-29 — Audit of `b4bf3e5` is `docs/AUDIT.md`. Highest source findings: `owner_withdraw` ignores a card block (`contracts/fare_engine/src/lib.rs:755`), admin `upgrade` has no timelock, and `tap_seq` / `tap_batch` do not need the rider. The driver UI does not call `authorize_tap`. Live validator self-enrol is closed. No redeploy from this audit.
- 2026-11-29 — A blocked card's owner cannot withdraw. That is the owner decision for audit finding H1. The owner stores the recovery address with `owner_set_recovery` while the card is open. Ops and the admin cannot write that address, and the owner cannot change it after the block. `ops_refund` has no destination argument. It pays the stored address, zeroes the balance, and emits `CardRefund`. A missing recovery address reuses `NotRegistered` (code 9) so `packages/kwanpass-clients/src/errors.ts` stays put. A second refund is `InvalidAmount`. Existing `owner_withdraw` and `bind_card` signatures are unchanged. The live wasm is not upgraded.

## Dead ends

None recorded on this branch. The same error twice gets written here, and work stops.

## Blocked

Nothing in the `pnpm check` steps is red on 29 Nov 2026. The wasm size cap is CI-only (contracts job, 128 KiB) and was not re-run here. The Stellar CLI is not required for `pnpm check`.

`cargo clippy --workspace --all-targets` exits 0 with warnings. `cargo clippy --workspace --all-targets -- -D warnings` exits 101 on those warnings (`too_many_arguments` on `pay_trip`, plus borrow and match lints). Clippy is not in CI. That is not a second failure of a product check, and the lints were not "fixed" in this docs-only unit.

Pull request `#47` is merged, not a block on writing code. Date: 29 Nov 2026 09:13:44 GMT. Merge commit `f8bd0fc98e90ed1f48f439e3e6d35a6838c16fc2` into `feat/render-deploy`. Verify with: `gh pr view 47 --repo dr-winner/KwanPass --json state,mergedAt,mergeCommit`. The qns7 anchor-biz deploy `dep-dc5upig473hc73b58aug` and web deploy `dep-dc5upig473hc73b58b70` went live green at 09:14 Accra (GMT). The gateway and the anchor platform were not redeployed and were healthy. Verify with: those Render deploy ids. Agents do the id check and the Testnet drive. They do not redeploy.

## Open questions for the owner

Dr Winner decides only: making the repo public, the buildathon submission or any public post under his name, mainnet or real funds, changing the core idea or track, spending real money, private keys not provided for Testnet, and irreversible repo actions (force-push of shared history, deleting repos). Everything else that can be reversed is the lead's decision.

The repo is still private (`PLAN.md` §7). Making it public is his, before the internal freeze on Tue 1 Dec 2026 15:00 GMT.

## For the lead (Stella Hack)

- `#47` is merged. Date: 29 Nov 2026 09:13:44 GMT. Merge commit `f8bd0fc98e90ed1f48f439e3e6d35a6838c16fc2` into `feat/render-deploy`. Verify with: `gh pr view 47 --repo dr-winner/KwanPass --json state,mergedAt,mergeCommit`. It carried the withdraw receipt fix (`6689bfa`) and did not change contract ids. Anchor-biz `dep-dc5upig473hc73b58aug` and web `dep-dc5upig473hc73b58b70` went live green at 09:14 Accra. Gateway and anchor platform were unchanged and healthy. Verify with: those deploy ids. No further redeploy is asked for in contract `01`.
- `#34` is a draft audit against `main` at `0080fad` (`audit/state-of-project` @ `24701e1`). Its stranger-debit PoC is the passing test `stranger_signature_must_not_debit_a_card` (`7ac51ad`). Its cap PoC `cap_remainder_must_not_sell_a_full_ride` failed because a second tap charged 3.00 of a 5.00 fare. `main` adopted that charge (`260e879`) and made the following tap free. The draft is stale. Recommendation: close it without merging. Options: close it, or leave it unmerged as a record. No deadline impact if it stays unmerged. Verify with: `gh pr view 34 --repo dr-winner/KwanPass --json state,isDraft`. Date checked: 29 Nov 2026.
- Contract `02` is not deployed. The README ids still run the old wasm: no taxi ceiling, and replay keys that persist until archived. A redeploy is the lead's call. This branch does not ask for one.
- Timelock: not added. Options: leave admin-only (this branch), or a later change with `upgrade_from_a_single_call_is_rejected`. A timelock slows a bad upgrade and slows a fix. No effect on the 1 Dec 15:00 GMT freeze unless someone also redeploys, which this branch does not do.
- Tap replay window: six ledger-days, then the same `client_seq` can charge again. `PayRef` is persistent, so the same payment ref does not credit again after that window. A longer tap window has to stay under the 7-day instance TTL.

## Follow-ups

Out of scope for the contract `02` review fixes. Not started. Date: 29 Nov 2026.

- `services/gateway` pool watcher (`watcher.ts`).
- `tap_batch` burn behaviour.
- TaxiTariff `TapGrant` max amount.
- `MAX_BATCH` is 37 on `main`, not 40. Each new `tap_batch` row reads a legacy persistent `TapSeen`, and 38 distinct bus taps are 401 footprint entries. The host cap is 400. The client constant in `packages/kwanpass-clients/src/offline.ts` matches. `docs/architecture.md` now says 37. Docs that still say 40 (`docs/DECISIONS.md`, `README.md`) are stale until contract `03`. After the persistent fallback is removed, the cap can return to 40.

H1 follow-ups. Not started. Date: 29 Nov 2026. The live wasm is not upgraded.

- `services/gateway/src/policy.ts` does not sponsor `owner_set_recovery` or `ops_refund`. A passkey that relies on the relay cannot call them until that list changes. On-chain the calls check auth.
- `contracts/RULES.md` still says `owner_withdraw` succeeds on a blocked card.
- `apps/web/src/passkey.ts` still says `withdrawFromCard` works on a frozen card. The generated fare client does not list `owner_set_recovery` or `ops_refund`. `owner_withdraw` and `bind_card` signatures did not change, so their call sites were left as they are.

## Corrections to the 29 Nov audit brief

The brief said the live qns7 app lags `main` until `#47` merges, including contract ids. The ids already matched before the merge. `#47` then merged at 09:13:44 GMT and the web and anchor-biz deploys went live at 09:14 Accra. The brief said both `#34` PoCs are fixed on `main`. The stranger debit is fixed. The cap PoC's expected behaviour was not adopted. The remainder charge is the rule.
