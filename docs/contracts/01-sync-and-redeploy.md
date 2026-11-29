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

1. `scripts/check-live-ids.mjs` fetches `https://kwanpass-web-stellar-qns7.onrender.com/kwanpass.staging.json` and exits 1 when any contract id differs from the README table. A fixture test feeds the v1 FareEngine id `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW` and expects a mismatch. That assertion fails if the comparator treats every id as equal, so the check can go red. The same test feeds the README FareEngine id `CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR` and expects a match. Run the live fetch once and paste the exit code. On 29 Nov 2026 the live file matched the README. If it exits 1, stop and write the diff in `PROGRESS.md`. Do not edit the README or the JSON to force a pass. If the README table and `apps/web/public/kwanpass.staging.json` ever differ, stop: the README says the file wins.
2. Drive top-up, then tap, then taxi, then withdraw on Testnet. Record every transaction hash in `PROGRESS.md`. `scripts/demo-onchain.sh` checks the on-chain amounts and exits non-zero when `expect_eq` fails. Also complete one SEP-24 test-mode deposit and one SEP-24 test-mode withdraw against qns7, because that is the path `#47` changed. A run from before 09:14 Accra does not count.
3. `pnpm check` is green.

## sensors

The fixture test, the live fetch, the Testnet drive, and `pnpm check`. `pnpm check:e2e` is not this sensor.

## status

todo
