status: todo

# 01 — Prove the live demo matches the repo

## goal

The ids a judge loads from the live site match the README, and a Testnet top-up, tap, taxi, and withdraw are recorded with transaction hashes in `PROGRESS.md`.

## output

One pull request into `main` with the id check and the hashes. Do not merge it. The lead merges.

## What is already done (29 Nov 2026)

`#47` is merged. Merged at 29 Nov 2026 09:13:44 GMT. Merge commit `f8bd0fc98e90ed1f48f439e3e6d35a6838c16fc2` into `feat/render-deploy`. It brought the withdraw receipt fix (`6689bfa`) onto the deploy branch. It did not change contract ids. Verify with: `gh pr view 47 --repo dr-winner/KwanPass --json state,mergedAt,mergeCommit`.

The qns7 anchor-biz and web redeploys went live green at 09:14 Accra (GMT). Anchor-biz deploy `dep-dc5upig473hc73b58aug`. Web deploy `dep-dc5upig473hc73b58b70`. The gateway and the anchor platform were not redeployed and were healthy. Verify with: those Render deploy ids. Do not redeploy them again for this unit.

## scope

`scripts/check-live-ids.mjs` and a test that calls its compare function. `PROGRESS.md`, for the transaction hashes only. No edit under `contracts/`, `services/`, `apps/`, `packages/`, or `render*.yaml`.

## never

Do not change a contract id. Do not redeploy. Do not merge this pull request or anything into `feat/render-deploy`. Do not commit a secret. Do not submit the buildathon form.

## done_when

1. Done. `pnpm check:live` runs the offline fixture `node --test scripts/check-live-ids.test.mjs`, then fetches `https://kwanpass-web-stellar-qns7.onrender.com/kwanpass.staging.json` and exits 1 when any contract id differs from the README Canonical Testnet table. The fixture `v1 fare engine id is a mismatch` uses `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW`. It fails when `mismatches` treats every id as equal, and passes when that v1 id is the only mismatch against `CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR`. On 29 Nov 2026 the live fetch exited 0. This command is not part of `pnpm check`. If the README table and `apps/web/public/kwanpass.staging.json` differ, the script exits 1 and names the file as the winner. Do not edit either to force a pass.
2. The lead drives top-up, then tap, then taxi, then withdraw on Testnet and records the transaction hashes in `PROGRESS.md`. Agents do not. `scripts/demo-onchain.sh` checks the on-chain amounts and exits non-zero when `expect_eq` fails. Also one SEP-24 test-mode deposit and one SEP-24 test-mode withdraw against qns7. A run from before 09:14 Accra does not count.
3. `pnpm check` is green. It stays offline: it does not call `pnpm check:live`.

## sensors

The fixture test, `pnpm check:live`, the lead's Testnet drive, and `pnpm check`. `pnpm check:e2e` is not this sensor.

## status

todo
