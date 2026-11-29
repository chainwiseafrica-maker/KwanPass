# Cold start

You have this repo and nothing else. Do not ask the owner to resend a document. Testnet only. Never commit a secret, a secret key, or an `.env` file.

`main` on 29 Nov 2026 was `0eda6ba`. The product behaviour lives in the code and `README.md`. `PLAN.md` is the 28 Nov schedule: use §5 for the cut-lines and §7 for the submission checklist. §6 still lists fare entry points that `3d9f8f1` removed. `docs/ACCEPTANCE.md`, `docs/DEMO_SCRIPT.md`, `docs/SECURITY.md`, `docs/DECISIONS.md`, `docs/TESTNET.md`, and `docs/HOSTING.md` carry a stale banner. Do not implement from them.

## First 10 minutes

1. Read `AGENTS.md`, then `PROGRESS.md`, then this file. Then `docs/architecture.md`.
2. Install Node 22 and pnpm `10.33.4` (`packageManager` in `package.json`). Install Rust stable with rustfmt (`cargo 1.100.1` and `rustfmt 1.11.0` passed `cargo fmt --all --check` here on 29 Nov 2026). The wasm target `wasm32v1-none` is only needed for `stellar contract build`, which `pnpm check` does not run.
3. `pnpm install --frozen-lockfile`, then `pnpm check`. It must finish green before you edit product code. What it runs is in `AGENTS.md`. `make check` is the same command.
4. Run the app against the public Testnet gateway, which needs no secrets:

   ```bash
   pnpm dev
   ```

   Vite serves `http://127.0.0.1:5173` and proxies `/api` to `https://kwanpass-gateway-qns7.onrender.com` unless `VITE_GATEWAY_ORIGIN` is set. `VITE_GATEWAY_PROXY=0` calls the gateway URL in `apps/web/public/kwanpass.staging.json` directly. Routes: `/`, `/start`, `/commuter`, `/validator`, `/driver`, `/wallet`, `/ops`. The health route is `/api/health`, not `/health`. On 29 Nov 2026 that URL returned `ok`, `relay`, `bind`, `issue`, `opsEnrol`, and `sep24` all true. It does not return contract ids.
5. A local gateway is optional. `services/gateway/src/main.ts` requires `FARE_ENGINE`, `TAXI_TARIFF`, `SETTLEMENT`, `KGHS_SAC`, `KGHS_ISSUER`, `CHANNELS_BASE_URL`, `CHANNELS_API_KEY`, and `SIM_SOURCE`. It listens on `127.0.0.1` and `PORT` (default `8790`):

   ```bash
   pnpm --filter @kwanpass/gateway dev
   ```

   Put those values in a gitignored `.env` or in `ENV_FILES`. `CHANNELS_BASE_URL`, `CHANNELS_API_KEY`, and `SIM_SOURCE` are named in `deploy/.env.example`. The root `.env.example` is the Testnet identity template, not the gateway one. Public contract ids are already in `apps/web/public/kwanpass.staging.json` and the README table. The Channels key is not in the repo. The live gateway already has one. Do not invent it and do not copy it into git.
6. Throwaway Testnet keys come from Friendbot, not from a committed file. `scripts/testnet-setup.sh` runs `stellar keys generate` and `stellar keys fund` (Friendbot via the Stellar CLI) into `.stellar-cli/`, which `.gitignore` covers. It writes public ids to `.env.testnet`. `.gitignore` ignores `.env` and `.env.*` except `.env.example`, so `.env.testnet` stays local. Never prefix a secret with `VITE_`. `scripts/demo-onchain.sh` is the Testnet round trip (top-up, bus, discounted train, 40-row `tap_batch`, replay, taxi, withdraw). It reads `.env.testnet` and prints transaction hashes, not seeds.
7. If `pnpm check` is green, open `docs/contracts/01-sync-and-redeploy.md`. `#47` is already merged and the qns7 web and anchor-biz redeploys are live. The remaining work is the live-id check and the Testnet drive in that file. Do not redeploy.

## Pick the next unit

Open `docs/contracts/` in filename order. Work the first file whose status is `todo`. Skip `docs/contracts/_TEMPLATE.md` (`status: template`). Read `goal`, `scope`, `never`, and `done_when` before editing. If you cannot name the test that fails before the change, do not start. When the unit is finished, set `status: done` in that file and update `PROGRESS.md` in the same commit.

The current order is `01-sync-and-redeploy.md`, then `02`, `03`, `04`, `05`.

## Report

Update `PROGRESS.md` (Done with the new commit, Current, Decisions, Dead ends, Blocked, Open questions). One commit per unit. Open a pull request into `main` with `.github/PULL_REQUEST_TEMPLATE.md`. Do not merge it. Paste the tail of `pnpm check`. A fresh reviewer, not the author, signs off.

## Deadline and cut-lines

Internal submission freeze Tue 1 Dec 2026 15:00 GMT. Hard outer limit 22:59 Accra the same day. Pitch Fri 4 Dec 2026, 12:00–17:00 GMT, at Payaza Africa, Accra. Confirm these against the official rules page; the lead owns that confirmation. The owner submits. Agents do not.

`PLAN.md` §5, drop in this order if the date slips:

1. The separate MTN MoMo developer sandbox. Paystack test mode, including the test MoMo number `0551234987`, is the path the anchor already runs. Do not drop that and call it this cut.
2. A visitor USDC path payment. There is no such flow in the contracts or the app.
3. SEP-24 withdraw. It exists on `main` (`services/anchor/src/withdraw.ts`), and the receipt fix is on the deploy branch as of the `#47` merge. Read `docs/contracts/01-sync-and-redeploy.md` before cutting it.
4. Anchor Platform. It exists (`services/anchor`, `render.anchor.yaml`). The Paystack-webhook fallback is the cut, not a rewrite.
5. NTAG 424 DNA SUN. `apps/web/src/nfc.ts` reads an NDEF text record. The SUN MAC is not implemented.

Do not cut: the three live contracts, the gateway relay, the passkey wallet and card binding, Web NFC or its QR stand-in, and idempotent `top_up_ref`. Those are on `main`.

## Who decides

Dr Winner decides only: making the repo public, the buildathon submission or any public post under his name, mainnet or real funds, changing the core idea or track, spending real money, private keys not provided for Testnet, and irreversible repo actions (force-push of shared history, deleting repos). Everything else that can be reversed is the lead's decision.

Stella Hack is the lead, the owner's delegate. An agent does not redeploy qns7 or merge into `feat/render-deploy` unless the contract it is on says the lead has gated that step.

## How to ask

One message, batched, to the person who decides. State the decision, your recommendation, two or three options, and the effect on the 1 Dec 15:00 GMT cutoff. Ask the lead about closing `#34` and about any further qns7 redeploy. Ask the owner only for the list above. Do not send a stream of questions. While you wait, take the next unit that is not blocked on the answer.

## Repo quirks

`cargo test` rewrites `contracts/fare_engine/test_snapshots/` as a side effect and does not fail when the JSON changes. After `pnpm check`, if `git status` shows only those snapshots, run `git checkout -- contracts`. Do not commit them. See `tests/README.md`.

`pnpm check:e2e` exits 1 and does not launch a browser. The Playwright scripts are not a CI suite. `tests/README.md` says why.

Contract ids in the README and in `apps/web/public/kwanpass.staging.json` matched the file served by `https://kwanpass-web-stellar-qns7.onrender.com/kwanpass.staging.json` when this page was written (29 Nov 2026). If they ever differ, the file in the app wins, as the README says. Do not "fix" an id by editing the JSON.
