status: todo

# 01 — Sync the deploy branch and redeploy qns7

## goal

The live demo at `kwanpass-web-stellar-qns7` and `kwanpass-gateway-qns7` runs the same commit the owner will submit. A judge can top up, tap, take a taxi, and withdraw on Testnet, and the transaction hashes are in `PROGRESS.md`.

## output

Pull request `#47` merged into `feat/render-deploy` by the lead, the qns7 services redeployed by the lead from that branch, and the hashes recorded by an agent after that. One follow-up pull request into `main` only if you add the id-compare test below. Do not merge that follow-up yourself. Do not merge `#47` yourself.

## What is already true (verified 29 Nov 2026)

`#47` is open. Title: "Sync feat/render-deploy with main (withdraw receipt fix)". Head is `main` at `0eda6ba`. Base is `feat/render-deploy` at `0fd150e`. Merging it updates the deploy branch. It does not merge the deploy branch into `main`.

The file list on `#47` is `render.anchor.yaml` (adds `SEP24_DEPOSIT_INFO_GENERATOR_TYPE=none`), `services/anchor/src/store.ts`, `services/anchor/src/withdraw.ts`, and `services/anchor/src/withdraw.test.ts`. That is the receipt fix from `6689bfa` ("Let the platform observer own the withdrawal receipt"). Contract ids are not in the diff.

`https://kwanpass-web-stellar-qns7.onrender.com/kwanpass.staging.json` already matched `apps/web/public/kwanpass.staging.json` and the README table (KGHS SAC `CBPEHOG3…`, Settlement `CBHJEFN2…`, FareEngine `CAIADCSL…`, TaxiTariff `CCH3ZV7Z…`). `https://kwanpass-gateway-qns7.onrender.com/api/health` returned `sep24: true` and the same `simSource` as the staging file. Health does not include contract ids. Do not treat an id compare as the red test. It is a regression sensor that is already green.

`#47`'s head is the branch `main`, so it moves when `main` moves. The lead merges it only when `main` contains the commits that should be deployed. An agent does not merge it.

## scope

`PROGRESS.md`. A new `scripts/check-live-ids.mjs` and a Vitest or node test that calls its compare function. No edit to contract ids. No edit under `contracts/`, `services/`, `apps/`, or `packages/` except the test if you place it in an existing package. Prefer `scripts/` so product code stays put.

## never

Do not reverse `#47` (do not open a pull request that merges `feat/render-deploy` into `main` for this unit). Do not change a contract id. Do not put a Channels key, a Paystack key, or a seed in the pull request. Do not merge `#47` and do not redeploy. Stella Hack gates both. Do not submit the buildathon form.

## done_when

1. Deploy branch contains the receipt fix. `git fetch origin feat/render-deploy`, then `git merge-base --is-ancestor 6689bfa origin/feat/render-deploy`. Before the lead merges `#47` this exits non-zero (`0fd150e` does not contain `6689bfa`). Record that red result. You do not merge. After Stella Hack merges `#47`, the same command exits 0.
2. Id regression sensor. Add `scripts/check-live-ids.mjs` that fetches the live `kwanpass.staging.json` and exits 1 when any contract id differs from `apps/web/public/kwanpass.staging.json`. A unit test feeds the v1 FareEngine id `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW` and expects a mismatch (that assertion fails if the comparator treats every id as equal). The same test feeds the canonical id `CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR` and expects a match. Run the live fetch once and paste the exit code. On 29 Nov 2026 the live fetch would have exited 0. If it exits 1, stop and write the diff in `PROGRESS.md`. Do not edit the JSON to make it pass.
3. After the lead redeploys qns7 from the updated `feat/render-deploy`, drive top-up, tap, taxi, and withdraw on Testnet. `scripts/demo-onchain.sh` covers the on-chain amounts and exits non-zero when `expect_eq` fails. Also complete one SEP-24 test-mode deposit and one SEP-24 test-mode withdraw against qns7, because that is the path `#47` changes and `demo-onchain.sh` does not. Record every transaction hash in `PROGRESS.md`. A run from before the redeploy does not count. Preparing the commands is your work. Triggering the redeploy is not.

## sensors

The merge-base command. The new id test. `pnpm check`. `scripts/demo-onchain.sh` with a local `.env.testnet`. The SEP-24 drive is manual on Testnet. `pnpm check:e2e` is not this sensor.

## status

todo
