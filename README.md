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

  rider -->|MoMo or card| anchor -->|KGHS to pool| gw
  gw -->|top_up_ref| fare
  val -->|tap or tap_batch| fare
  drv -->|pay_trip| taxi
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

Network passphrase `Test SDF Network ; September 2015`. RPC `https://soroban-testnet.stellar.org`.

| Contract | Id |
|---|---|
| KGHS SAC | [CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ](https://stellar.expert/explorer/testnet/contract/CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ) |
| Settlement | [CB27OP6W6GN2L55PGH3BUUKHP3XBXNR5Q6JAHJ5XTUQM236PMVYGWVF3](https://stellar.expert/explorer/testnet/contract/CB27OP6W6GN2L55PGH3BUUKHP3XBXNR5Q6JAHJ5XTUQM236PMVYGWVF3) |
| FareEngine | [CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW](https://stellar.expert/explorer/testnet/contract/CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW) |
| TaxiTariff | [CDYQDFHXYSX5RJXE4OFBCEE6U4R6PPJSCQNO74DDDXKUHEDDUHCUH5N2](https://stellar.expert/explorer/testnet/contract/CDYQDFHXYSX5RJXE4OFBCEE6U4R6PPJSCQNO74DDDXKUHEDDUHCUH5N2) |

Transaction hashes from setup and the canonical rehearsal are in `docs/TESTNET.md`. `scripts/demo-onchain.sh` is the repeatable run (top-up, bus, discounted train, 40-row `tap_batch`, replay, taxi, withdraw) for these ids. It needs the local Testnet identities.

Live Testnet rides, each linked on Stellar Expert:

- [Bus tap](https://stellar.expert/explorer/testnet/tx/96dcc874ba2edde7a3dae45f0b9c08fe96909cf8acdc5cd6060ccaca693a54c1) `96dcc874ba2edde7a3dae45f0b9c08fe96909cf8acdc5cd6060ccaca693a54c1`
- [Train tap with the transfer discount](https://stellar.expert/explorer/testnet/tx/1c0aafd902796a75ecb521bc875f8f74d7c21d1c978e98d5d6c63e0f099ae1b0) `1c0aafd902796a75ecb521bc875f8f74d7c21d1c978e98d5d6c63e0f099ae1b0`
- [40-tap batch](https://stellar.expert/explorer/testnet/tx/adf63b788b5d37a5f30d0b6aa427d1fd8919a275fbe6917af689f477d514d9c4) `adf63b788b5d37a5f30d0b6aa427d1fd8919a275fbe6917af689f477d514d9c4`
- [Replay, all duplicates](https://stellar.expert/explorer/testnet/tx/4af13b4ba468d03b34a570e6425fa1df2af3677c497697eada9bb9e056094ab3) `4af13b4ba468d03b34a570e6425fa1df2af3677c497697eada9bb9e056094ab3`
- [Taxi 21.60 KGHS, driver paid 21.06](https://stellar.expert/explorer/testnet/tx/1b565c30fe15a16c421f8372bcde1bc21c8c7adc57f133f837d336929327f0a5) `1b565c30fe15a16c421f8372bcde1bc21c8c7adc57f133f837d336929327f0a5`

## Run locally

Requirements: Node.js 22, pnpm 10, and the canonical `demo.env` kept outside this repo.

```bash
pnpm install
scripts/export-demo-env.sh /path/to/demo.env
pnpm dev
```

Open http://127.0.0.1:5173 . Routes are `/commuter`, `/validator`, `/driver`, and `/ops`. `pnpm dev` starts the payment API on port 8788, the demo signer on port 8787, and the Vite app. Top-up and cash-out require the same HMAC as the payment webhook. The signer adds it. The browser never sees a signing key.

The pitch script is `docs/DEMO_SCRIPT.md`. The threat model is `docs/SECURITY.md`.

## Public demo

One Render Blueprint hosts the web app, the payment API, and the demo signer. The site stays on the private repository. Routes are `/`, `/commuter`, `/validator`, `/driver`, and `/ops` on the `kwanpass-web` URL. The owner steps are in `docs/HOSTING.md`.

The public services run with `DEMO_MODE=1`: Stellar Testnet only, rate limits, and a top-up cap so the pool account cannot be emptied. The signer accepts taps and taxi trips only for cards 1001–1040. Admin routes stay closed until `ADMIN_TOKEN` is set on `kwanpass-signer`. Signing keys stay in the API and signer environment. They are not in the static build.

The live site is https://kwanpass-web-rpq9.onrender.com .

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
- A licensed MoMo anchor via SEP-24. The anchor calls the same signed webhook this API already checks, and the relayer then calls `FareEngine::top_up`.
- NFC validators on the vehicle. The web app's QR scan is the stand-in.

## Layout

- `contracts/fare_engine` — pool, caps, discount, `tap`, `tap_batch`.
- `contracts/taxi_tariff` — versioned meter, `quote`, `pay_trip`.
- `contracts/settlement` — bps splits, accrual, instant taxi credit, `withdraw`.
- `packages/kwanpass-clients` — TypeScript bindings and fare helpers.
- `apps/web` — the PWA for commuter, validator, driver, and ops.
- `services/gateway` — fee relay (OpenZeppelin Channels), card binding, SEP-24 wallet client, pool watcher.
- `services/anchor` — our SEP-24 anchor on Stellar Anchor Platform; Paystack is the cedi payment leg.
- `deploy/` — one-VM deploy kit (Docker Compose, Caddy HTTPS, bootstrap).

## Team

dr-winner
