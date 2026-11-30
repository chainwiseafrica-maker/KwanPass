# KwanPass

[![CI](https://github.com/dr-winner/KwanPass/actions/workflows/ci.yml/badge.svg)](https://github.com/dr-winner/KwanPass/actions/workflows/ci.yml)

One KGHS balance for Accra. Tap the bus, take the train at half fare, and pay a metered taxi, with the driver settled on Stellar in the same transaction.

## Problem

Accra commuters juggle cash and MoMo across Aayalolo buses, the train, and metered taxis. Drivers wait on settlement. A rider who changes mode in the same hour still pays the full second fare, and nobody can show a shared daily cap.

## Solution

KwanPass is a custodial card on Stellar Testnet. FareEngine holds the KGHS pool and enforces the rules. TaxiTariff meters the trip. Settlement splits every fare and pays the taxi driver immediately. Bus and train operators accrue and withdraw. A validator can queue taps with no signal and settle them in one `tap_batch`.

## How this differs from MMTL Tap n' Go

Tap n' Go promised one MoMo-loadable card across modes. KwanPass puts the rules and the payout on a public ledger:

- Instant on-chain settlement to drivers and operators, not a later batch file.
- Contract-enforced daily caps, and a bus-to-train discount inside a one-hour window.
- Offline batch taps that price against ledger time when they sync.
- Open Stellar rails: the asset, the fares, and the split are contracts anyone can read.

## Architecture

```mermaid
flowchart LR
  rider[Commuter card]
  anchor[services/anchor SEP-24 + Paystack]
  gw[services/gateway relay + watcher]
  val[Validator]
  drv[Driver meter]
  ops[Ops]
  fare[FareEngine]
  taxi[TaxiTariff]
  settle[Settlement]
  kghs[KGHS SAC]

  rider -->|MoMo or card in test mode| anchor
  anchor -->|KGHS payment to pool| fare
  anchor -.->|Horizon payment observed| gw
  gw -->|top_up_ref| fare
  val -->|tap_seq or tap_batch| fare
  drv -->|pay_trip| taxi
  rider -->|authorize_tap grant| taxi
  taxi -->|debit_for_taxi| fare
  taxi -->|settle_instant| settle
  fare -->|record_operator_accrual| settle
  fare --> kghs
  settle --> kghs
  drv -->|withdraw| settle
  ops -->|fares, splits, live events| fare
  ops --> settle
```

The 20 GHS daily cap is bus and train only. A taxi is charged in full from the card balance and does not reduce the cap. Defaults, in stroops (`1 GHS = 10_000_000`): bus 50,000,000, train 80,000,000, train inside 60 minutes of a bus tap 40,000,000, taxi `100,000,000 + 30,000,000 per km + 5,000,000 per waiting minute`. Bus and train store 9,000 / 0 / 100 / 150 bps. Settlement adds the unpaid 750 bps and any division dust to the operator, so a round fare pays the operator 9,750 bps (4.875 GHS of a 5.00 GHS bus fare). Taxi stores 0 / 9,750 / 100 / 150, and the driver receives that share: 21.06 GHS of a 21.60 GHS trip. See `docs/DECISIONS.md`.

## Canonical Testnet

Network passphrase `Test SDF Network ; September 2015`. RPC `https://soroban-testnet.stellar.org`. The ids below are the friendbot deployment. Each contract exports `upgrade` (admin only, no timelock), so a wasm change keeps these ids. `apps/web/public/kwanpass.staging.json` is the single source the app reads; if this table and that file ever differ, the file wins.

| Contract | Id |
|---|---|
| KGHS SAC | [CBPEHOG3JMYMP62SQIZCBCYOOWELHXAQT2KU34ORNLBIDAAZCZKIS2QE](https://stellar.expert/explorer/testnet/contract/CBPEHOG3JMYMP62SQIZCBCYOOWELHXAQT2KU34ORNLBIDAAZCZKIS2QE) |
| Settlement | [CBHJEFN2MZS5UMSER3JKEKSVYFPNU4F2EEFZZNLBVE7PTD3R3TG32HZ5](https://stellar.expert/explorer/testnet/contract/CBHJEFN2MZS5UMSER3JKEKSVYFPNU4F2EEFZZNLBVE7PTD3R3TG32HZ5) |
| FareEngine | [CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR](https://stellar.expert/explorer/testnet/contract/CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR) |
| TaxiTariff | [CCH3ZV7ZXCG434JYJ45BEJTYJUE4QHCL6RYN2722JSKXP6LU7WRM5UA5](https://stellar.expert/explorer/testnet/contract/CCH3ZV7ZXCG434JYJ45BEJTYJUE4QHCL6RYN2722JSKXP6LU7WRM5UA5) |

Installed wasm on those ids matches the wasm built from this tree (Soroban RPC, 29 Nov 2026, after an in-place `upgrade`). The ids did not change. FareEngine `bcf1053399a1d5ae171a140d3d717589b45c8df86a3ade65d736dc9f3989ab38` (22,389 bytes), Settlement `a7ba739a94cebebe20eb4f40266e66ccaf996f27f8e880ad419c78329d5eee92` (9,210 bytes), TaxiTariff `b2a44dee203710a9a6dae4ab14c4f0924432476b237ca289d2f45ec089858125` (10,727 bytes). Settlement was already that hash. FareEngine upload [`ae592eaaa39aa4eb23f0f1c24c40c1d5d0cff17d32077c07f75cf164921c59b6`](https://stellar.expert/explorer/testnet/tx/ae592eaaa39aa4eb23f0f1c24c40c1d5d0cff17d32077c07f75cf164921c59b6), upgrade [`48597c5f903bbcd1da6c3c4e1c3dee60396a7f66937cafb491fc9ad76a955165`](https://stellar.expert/explorer/testnet/tx/48597c5f903bbcd1da6c3c4e1c3dee60396a7f66937cafb491fc9ad76a955165). TaxiTariff upload [`30069621dc42b2629c20efbf2b88559f96c4e3147e9da791b51ab1653a97a020`](https://stellar.expert/explorer/testnet/tx/30069621dc42b2629c20efbf2b88559f96c4e3147e9da791b51ab1653a97a020), upgrade [`a70fb1927e0d8ed3e80d66e42efa3bfba08fd6a541fba9b7f34b3bdbaaa1ba12`](https://stellar.expert/explorer/testnet/tx/a70fb1927e0d8ed3e80d66e42efa3bfba08fd6a541fba9b7f34b3bdbaaa1ba12). Verify with: `node scripts/wasm-hashes.mjs`.

### Previous deployment (v2, 28 Nov 2026)

KGHS SAC `CB2U37M5T7XM2ORHBRX6ORBFXURVD7KLHW7QTPND2AVEEED5CODHNIOP`, Settlement `CAMZM3IGT37DF2AWA2AEV6BBRPQOBD7WWUYP62KLTBIMW2Q2CFL4DBGB`, FareEngine `CD4S42QGTDGPTTP7JPZMMRTFSTXIYGAWSK3FXUIAKVUXZWWBWT6O3675`, TaxiTariff `CBJPZS3SJZLMZYQYRCRCT6E3UCBFUDFRHSXSL5WNFUKFCJJPBGFCR6TB`.

### Previous deployment (v1, kept for the recorded rides below)

KGHS SAC `CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ`, Settlement `CB27OP6W6GN2L55PGH3BUUKHP3XBXNR5Q6JAHJ5XTUQM236PMVYGWVF3`, FareEngine `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW`, TaxiTariff `CDYQDFHXYSX5RJXE4OFBCEE6U4R6PPJSCQNO74DDDXKUHEDDUHCUH5N2`. The rides listed under "Live Testnet rides" ran on these ids.

Transaction hashes from the v1 setup and rehearsal are in `docs/TESTNET.md`. `scripts/demo-onchain.sh` is the repeatable run (top-up, bus, discounted train, `tap_batch`, replay, taxi, withdraw). FareEngine stops a batch at 37 rows. It needs the local Testnet identities for the deployment in `.env.testnet`.

Live Testnet rides on the v1 ids, each linked on Stellar Expert:

- [Bus tap](https://stellar.expert/explorer/testnet/tx/96dcc874ba2edde7a3dae45f0b9c08fe96909cf8acdc5cd6060ccaca693a54c1) `96dcc874ba2edde7a3dae45f0b9c08fe96909cf8acdc5cd6060ccaca693a54c1`
- [Train tap with the transfer discount](https://stellar.expert/explorer/testnet/tx/1c0aafd902796a75ecb521bc875f8f74d7c21d1c978e98d5d6c63e0f099ae1b0) `1c0aafd902796a75ecb521bc875f8f74d7c21d1c978e98d5d6c63e0f099ae1b0`
- [40-tap batch on the v1 ids, before the 37-row cap](https://stellar.expert/explorer/testnet/tx/adf63b788b5d37a5f30d0b6aa427d1fd8919a275fbe6917af689f477d514d9c4) `adf63b788b5d37a5f30d0b6aa427d1fd8919a275fbe6917af689f477d514d9c4`
- [Replay, all duplicates](https://stellar.expert/explorer/testnet/tx/4af13b4ba468d03b34a570e6425fa1df2af3677c497697eada9bb9e056094ab3) `4af13b4ba468d03b34a570e6425fa1df2af3677c497697eada9bb9e056094ab3`
- [Taxi 21.60 KGHS, driver paid 21.06](https://stellar.expert/explorer/testnet/tx/1b565c30fe15a16c421f8372bcde1bc21c8c7adc57f133f837d336929327f0a5) `1b565c30fe15a16c421f8372bcde1bc21c8c7adc57f133f837d336929327f0a5`

## Run locally

Requirements: Node.js 22 and pnpm 10.

```bash
pnpm install
pnpm dev                       # Vite app on http://127.0.0.1:5173
pnpm --filter @kwanpass/gateway dev   # fee-sponsoring relay and demo endpoints (needs the env in services/gateway)
```

`pnpm dev` proxies `/api` to the public Testnet gateway (`https://kwanpass-gateway-qns7.onrender.com`, override with `VITE_GATEWAY_ORIGIN`), so the page on `127.0.0.1:5173` can call `/api/health` and `/api/validators/status` without a CORS error. Set `VITE_GATEWAY_PROXY=0` to call the gateway URL in `kwanpass.staging.json` directly. The gateway's own allowlist already includes `http://localhost:5173` and `http://127.0.0.1:5173` when you run it locally. The live health route is `/api/health`, not `/health`.

The contract ids the app loads are in `apps/web/public/kwanpass.staging.json` (the table above). A fresh `scripts/testnet-setup.sh` deploys a new set with friendbot keys and writes `.env.testnet`. That file is gitignored.

Routes are `/`, `/start`, `/commuter`, `/validator`, `/driver`, `/wallet` and `/ops`. The browser holds only a passkey and a per-phone device key; it never sees a funded signing key. The gateway signs nothing for a rider. It relays and sponsors fees through OpenZeppelin Channels, enforces an allowlist of contract calls, and rate-limits by client address. Gateway settings are listed in `services/gateway/src/main.ts`. The SEP-24 anchor (top-up with MTN MoMo or card through Paystack test mode) lives in `services/anchor`; see its README.

The pitch script is `docs/DEMO_SCRIPT.md`. The threat model is `docs/SECURITY.md`.

## Public demo

`render.yaml` and `render.anchor.yaml` are the Blueprints. The qns7 stack is built from the `feat/render-deploy` branch, not from `main`: `kwanpass-web-stellar` (static site), `kwanpass-gateway`, and the Anchor Platform with its KwanPass business server. That branch has to be updated, and the gateway env vars rebuilt, before the live site uses the contract ids in this file. The repository and the live services stay private to the team. Everything runs on Stellar Testnet with Paystack in test mode.

- App: https://kwanpass-web-stellar-qns7.onrender.com
- Gateway health: https://kwanpass-gateway-qns7.onrender.com/api/health

What a judge should click, in order: `/start` (create a passkey card) → `/commuter` (top up with the MTN test number 0551234987, then see the balance) → `/validator` (register this phone, then tap the card on a bus and a train inside an hour) → `/driver` (taxi trip) → `/ops` (operator view: split, block a card, switch a validator). Cards 1001–1040 are demo cards that were topped up for the rehearsal.

Signing keys live in the service environments. They are not in the static build, and no seed is ever committed. `docs/HOSTING.md` is the earlier hosting note for the v1 API and signer and is superseded.

## Tests

```bash
cargo test --workspace
stellar contract build
pnpm -r typecheck
pnpm -r test
pnpm -r build
bash -n scripts/*.sh
```

`stellar contract build` writes `fare_engine.wasm`, `taxi_tariff.wasm`, and `settlement.wasm`. Each must stay under 128 KiB. `contracts/kwanpass` is an earlier pass and is not part of this build.

## Mainnet path

Testnet KGHS stands in for cedis. A production deployment needs:

- A licensed bank or EMI to custody the real cedi float under the Payment Systems and Services Act, 2019 (Act 987). KwanPass does not hold customer cedis.
- Audited contracts, with fare and block admin at that institution.
- A licensed MoMo anchor via SEP-24. The anchor calls the same signed webhook this API already checks, and the relayer then calls `FareEngine::top_up_ref`.
- NFC validators on the vehicle. The web app's QR scan is the stand-in.

## Layout

- `contracts/fare_engine` — pool, caps, discount, `tap_seq`, `tap_batch`.
- `contracts/taxi_tariff` — versioned meter, `quote`, `pay_trip`.
- `contracts/settlement` — bps splits, accrual, instant taxi credit, `withdraw`.
- `packages/kwanpass-clients` — TypeScript bindings and fare helpers.
- `apps/web` — the PWA for commuter, validator, driver, and ops.
- `services/gateway` — fee relay (OpenZeppelin Channels), card binding, SEP-24 wallet client, pool watcher.
- `services/anchor` — our SEP-24 anchor on Stellar Anchor Platform; Paystack is the cedi payment leg.
- `deploy/` — one-VM deploy kit (Docker Compose, Caddy HTTPS, bootstrap).

## Team

dr-winner
