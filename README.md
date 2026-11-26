# KwanPass

KwanPass is one tap-to-pay balance for Ghana's Aayalolo buses, trains, and metered taxis. Riders hold KGHS inside a custodial pool. Drivers and operators settle on Stellar. Fare caps and the bus-to-train discount are enforced by Soroban contracts.

This tree is the Wave 1 contract loop on Testnet: top up, bus tap, discounted train tap, metered taxi, then withdraw.

## Layout

- `contracts/fare_engine` — KGHS pool, card balances, daily cap, bus-to-train discount, tap.
- `contracts/taxi_tariff` — versioned taxi tariff, `quote`, and `pay_trip`.
- `contracts/settlement` — basis-point splits, bus/train accrual, instant taxi credit, `withdraw`.
- `contracts/kwanpass` — older pass contract. It is not part of the fare workspace.
- `scripts/testnet-setup.sh` — identities, KGHS, deploy, link.
- `scripts/testnet-demo.sh` — card 1001 bus, discounted train, taxi, withdraw.
- `web/` — Next.js app. Not used by the contract demo.
- `docs/DECISIONS.md` — amounts and the split.
- `docs/TESTNET.md` — contract ids and transaction hashes from a Testnet run.

## Money

KGHS has 7 decimals. `1 GHS = 10_000_000` stroops. Contracts use integers only.

| Fare | Stroops |
|---|---:|
| Daily cap | 200_000_000 |
| Bus | 50_000_000 |
| Train | 80_000_000 |
| Train within 60 minutes of a bus tap | 40_000_000 |
| Taxi | 100_000_000 + 30_000_000 per km + 5_000_000 per waiting minute |

Bus and train modes are `1` and `2`. The stored split is 10,000 bps: bus/train operator 9,750 / driver 0 / union 100 / platform 150. Taxi pays that 9,750 to the driver. Integer dust goes to the operator leg. See `docs/DECISIONS.md`.

## Commands

Requirements: Rust stable with the `wasm32v1-none` target, Stellar CLI 30.0.1, and `soroban-sdk` 30.0.0-rc.1 (the Testnet row on the Stellar software-versions page).

```bash
cargo test --workspace
stellar contract build
bash -n scripts/*.sh
scripts/testnet-setup.sh
scripts/testnet-demo.sh
```

`stellar contract build` writes:

- `target/wasm32v1-none/release/fare_engine.wasm`
- `target/wasm32v1-none/release/settlement.wasm`
- `target/wasm32v1-none/release/taxi_tariff.wasm`

Setup prints public ids and writes them to `.env.testnet`. That file is gitignored. Secret keys stay in `.stellar-cli/`, which is also gitignored. The demo reads `.env.testnet` and prints balances plus transaction hashes.

Testnet RPC is `https://soroban-testnet.stellar.org`. The network passphrase is `Test SDF Network ; September 2015`.
