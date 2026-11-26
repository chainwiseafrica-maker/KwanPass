# KwanPass

KwanPass is one tap-to-pay balance for Ghana's buses, trains, and metered taxis. Riders hold KGHS inside a custodial pool. Drivers and operators settle on Stellar. Fare caps and the bus-to-train discount are enforced by Soroban contracts.

## Layout

- `contracts/fare_engine` — KGHS pool, card balances, daily cap, bus-to-train discount, tap, and offline `tap_batch`.
- `contracts/taxi_tariff` — versioned taxi tariff, `quote`, and `pay_trip`.
- `contracts/settlement` — basis-point splits, bus/train accrual, instant taxi credit, `withdraw`.
- `contracts/kwanpass` — older pass contract. It is not part of the fare workspace.
- `packages/kwanpass-clients` — TypeScript bindings and fare helpers.
- `apps/web` — React + Vite PWA: commuter, validator (offline outbox), driver, and ops.
- `web/` — older Next.js app. Leave it as it is.
- `scripts/testnet-setup.sh` — identities, KGHS, deploy, link.
- `scripts/testnet-demo.sh` — CLI demo for card 1001.
- `docs/DECISIONS.md` — amounts and the split.
- `docs/TESTNET.md` — contract ids and transaction hashes.

## Money

KGHS has 7 decimals. `1 GHS = 10_000_000` stroops. Contracts and the app use integers only.

| Fare | Stroops |
|---|---:|
| Daily cap | 200_000_000 |
| Bus (mode 1) | 50_000_000 |
| Train (mode 2) | 80_000_000 |
| Train within 60 minutes of a bus tap | 40_000_000 |
| Taxi | 100_000_000 + 30_000_000 per km + 5_000_000 per waiting minute |

Bus and train pay the operator 9,750 bps. Taxi pays that 9,750 to the driver. Union is 100 bps and platform is 150. Integer dust goes to the operator leg. See `docs/DECISIONS.md`.

The 20 GHS daily cap applies to bus and train taps only. A taxi is charged in full from the card balance and does not change the cap remaining. A 3.2 km ride with 4 minutes of waiting is 21.60 GHS.

`FareEngine::tap_batch` settles up to 40 offline taps in one transaction. A longer batch is rejected. Time comes from the ledger at sync, not from the phone. See `docs/DECISIONS.md`.

## Contracts

Requirements: Rust stable with the `wasm32v1-none` target, Stellar CLI 30.0.1, and `soroban-sdk` 30.0.0-rc.1.

```bash
cargo test --workspace
stellar contract build
bash -n scripts/*.sh
scripts/testnet-setup.sh
scripts/testnet-demo.sh
```

Testnet RPC is `https://soroban-testnet.stellar.org`. The network passphrase is `Test SDF Network ; September 2015`.

## Web app

Requirements: Node.js 22 and pnpm 10.

```bash
pnpm install
scripts/testnet-setup.sh
node scripts/write-public-config.mjs
scripts/export-demo-env.sh
pnpm --dir apps/web dev
```

Open http://127.0.0.1:5173 . The dev command starts the Vite app and a local demo API on port 8787. Routes are `/commuter`, `/validator`, `/driver`, and `/ops`. On `/validator`, refresh the snapshot, turn on offline mode, queue taps, then sync them in batches of at most 40. `/ops` reads live Testnet events and can update fares, the tariff, validators, and the split. Demo signing reads `ADMIN_SECRET`, `POOL_SECRET`, `VALIDATOR_SECRET`, `DRIVER_SECRET`, and `OPERATOR_SECRET` from the gitignored `.env`. Those values are never sent to the browser. `.env.example` lists the names.

`scripts/export-demo-env.sh` copies the seeds out of `.stellar-cli` with `stellar keys secret`. If you already have a deployment, skip `testnet-setup.sh` and point `.env` at that deployment's keys. The committed config matches the Wave 2 ids in `docs/TESTNET.md`.

```bash
pnpm -r typecheck
pnpm -r test
pnpm -r build
```

Regenerate the bindings after a new deploy:

```bash
scripts/generate-bindings.sh
```

That runs `npx @stellar/stellar-sdk@17.4.0 generate --network testnet`. The Stellar CLI command `stellar contract bindings typescript` is deprecated and targets an older SDK.

## 60-second demo

1. **Ride.** Open the commuter screen and switch to a new card number. Tap **Top up 50 KGHS**. The balance comes from FareEngine.
2. **Validate.** Choose Bus, 3 km, the same card, **Charge tap**. The receipt shows 5.00 KGHS and 15.00 left on the daily cap.
3. Switch to Train and charge again. The receipt shows 4.00 KGHS and **Transfer discount: Applied**. Cap left is 11.00.
4. **Drive.** Press **Simulate 3.2 km / 4 min wait**. The live quote is 21.60 KGHS. Charge the card. The fare succeeds after the bus and train taps, and the driver's pending balance rises by 21.06 KGHS. **Withdraw**, then open **Cash out to MoMo (Mock)** — the receipt says it is a mock.

Wallet connect on the validator and driver screens uses Stellar Wallets Kit (Varial, formerly Freighter, plus the other default wallets) on Testnet. Demo mode does not need a browser wallet.
