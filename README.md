# KwanPass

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
  momo[Sandbox MoMo or card]
  api[services/api]
  val[Validator]
  drv[Driver meter]
  ops[Ops]
  fare[FareEngine]
  taxi[TaxiTariff]
  settle[Settlement]
  kghs[KGHS SAC]

  rider --> momo --> api
  api -->|top_up| fare
  val -->|tap or tap_batch| fare
  drv -->|pay_trip| taxi
  taxi -->|debit_for_taxi| fare
  taxi -->|settle_instant| settle
  fare -->|record_operator_accrual| settle
  fare --> kghs
  settle --> kghs
  drv -->|withdraw and cash-out| api
  ops -->|fares, splits, live events| fare
  ops --> settle
```

The 20 GHS daily cap is bus and train only. A taxi is charged in full from the card balance and does not reduce the cap. Defaults, in stroops (`1 GHS = 10_000_000`): bus 50,000,000, train 80,000,000, train inside 60 minutes of a bus tap 40,000,000, taxi `100,000,000 + 30,000,000 per km + 5,000,000 per waiting minute`. Bus and train pay the operator 9,750 bps. Taxi pays that 9,750 to the driver. Union is 100 bps and platform is 150. Integer dust goes to the operator leg. See `docs/DECISIONS.md`.

## Canonical Testnet

Network passphrase `Test SDF Network ; September 2015`. RPC `https://soroban-testnet.stellar.org`.

| Contract | Id |
|---|---|
| KGHS SAC | [CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ](https://stellar.expert/explorer/testnet/contract/CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ) |
| Settlement | [CCCQAWLYLPEYBGBZZNNOLXCWTUTAZYPGZYH5OWRAWCMOVYYOH7YFQJRT](https://stellar.expert/explorer/testnet/contract/CCCQAWLYLPEYBGBZZNNOLXCWTUTAZYPGZYH5OWRAWCMOVYYOH7YFQJRT) |
| FareEngine | [CC2PCIJB7IFVSZU3ENBLK2MN3M5FLET3SWZDYV4N3Z6BZO2Q72JDPEOX](https://stellar.expert/explorer/testnet/contract/CC2PCIJB7IFVSZU3ENBLK2MN3M5FLET3SWZDYV4N3Z6BZO2Q72JDPEOX) |
| TaxiTariff | [CB7ITNOX6JBQ2T6YMPCU7BIDOLNJCGVOVALH7NF6BJMNVFQ4W4VHUFND](https://stellar.expert/explorer/testnet/contract/CB7ITNOX6JBQ2T6YMPCU7BIDOLNJCGVOVALH7NF6BJMNVFQ4W4VHUFND) |

Transaction hashes from setup and earlier demos are in `docs/TESTNET.md`.

## Run locally

Requirements: Node.js 22, pnpm 10, and the canonical `demo.env` kept outside this repo.

```bash
pnpm install
scripts/export-demo-env.sh /path/to/demo.env
pnpm dev
```

Open http://127.0.0.1:5173 . Routes are `/commuter`, `/validator`, `/driver`, and `/ops`. `pnpm dev` starts the payment API on port 8788, the demo signer on port 8787, and the Vite app. The browser never sees a signing key.

The pitch script is `docs/DEMO_SCRIPT.md`. The threat model is `docs/SECURITY.md`.

## Tests

```bash
cargo test --workspace
stellar contract build
pnpm -r typecheck
pnpm -r test
pnpm -r build
bash -n scripts/*.sh
```

`stellar contract build` writes `fare_engine.wasm`, `taxi_tariff.wasm`, and `settlement.wasm`. Each must stay under 128 KiB. `contracts/kwanpass` and `web/` are the earlier pass and are not part of this build.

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
- `services/api` — HMAC webhooks, sandbox MoMo and card checkout, cash-out.
- `web/` — older Next.js app. Leave it as it is.

## Team

dr-winner
