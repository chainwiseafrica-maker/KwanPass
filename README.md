# KwanPass

KwanPass is one tap-to-pay balance for Ghana's buses, trains, and metered taxis. Riders hold KGHS inside a custodial pool. Drivers and operators settle on Stellar. Fare caps and the bus-to-train discount are enforced by Soroban contracts.

## Layout

- `contracts/fare_engine` — KGHS pool, card balances, daily cap, bus-to-train discount, tap, and offline `tap_batch`.
- `contracts/taxi_tariff` — versioned taxi tariff, `quote`, and `pay_trip`.
- `contracts/settlement` — basis-point splits, bus/train accrual, instant taxi credit, `withdraw`.
- `contracts/kwanpass` — older pass contract. It is not part of the fare workspace.
- `packages/kwanpass-clients` — TypeScript bindings and fare helpers.
- `apps/web` — React + Vite PWA: commuter, validator (offline outbox), driver, and ops.
- `services/api` — signed top-up webhooks, sandbox MoMo and card checkout, and cash-out.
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
scripts/fund-demo-cards.sh
node scripts/capture-demo-env.mjs /path/to/demo.env
scripts/export-demo-env.sh /path/to/demo.env
pnpm dev
```

`pnpm dev` starts three processes: `services/api` on port 8788, the demo signer on port 8787, and the Vite app on http://127.0.0.1:5173 . Vite proxies `/api/demo` to the signer and `/api` plus `/sandbox` to `services/api`.

Routes are `/commuter`, `/validator`, `/driver`, and `/ops`. Top-up on `/commuter` asks for MoMo or card, opens the sandbox checkout, and credits the card after `POST /api/webhooks/payment`. Cash-out on `/driver` and `/ops` calls `POST /api/cashout`, which runs `Settlement::withdraw` and returns a sandbox MoMo receipt. On `/validator`, refresh the snapshot, turn on offline mode, queue taps, then sync them in batches of at most 40. `/ops` also reads live Testnet events and can update fares, the tariff, validators, and the split.

Signing keys stay in the gitignored `.env`. The browser never sees them. `.env.example` lists the names. `POOL_SECRET` pays `top_up`. `DRIVER_SECRET` and `OPERATOR_SECRET` sign withdrawals. `WEBHOOK_SECRET` is the HMAC key.

`scripts/export-demo-env.sh /path/to/demo.env` copies that file into `.env` and `.env.testnet`, refreshes `apps/web/public/kwanpass.config.json`, and imports the Stellar identities. Without a path, it reads the identities already in `.stellar-cli`. Keep the canonical `demo.env` outside the repo. The committed config matches the canonical deployment in `docs/TESTNET.md`.

`scripts/fund-demo-cards.sh` tops up cards 1001–1010 with 200 KGHS each.

### Payment API

| Call | Behaviour |
|---|---|
| `POST /api/topup/initiate` | `{ card, amount, method: "momo" or "card" }` creates a pending `payment_ref`. |
| `GET /sandbox/pay/:ref` | Sandbox MoMo or test-card page. Clearly marked SANDBOX / TEST. |
| `POST /api/webhooks/payment` | HMAC-SHA256 of `timestamp.body` in `X-KwanPass-Signature`, with `X-KwanPass-Timestamp`. Skew over 5 minutes is rejected. A repeated `payment_ref` returns 200 and does not credit again. |
| `GET /api/payments/:ref` | Status and transaction hash. |
| `POST /api/cashout` | `{ role: "driver" or "operator", phone }` withdraws pending KGHS and returns a sandbox payout reference. |
| `GET /api/health` | Process check. |

Set `ANCHOR_SEP24_URL` to a SEP-24 transfer server that can deposit KGHS. The initiate call then returns that interactive URL. If the anchor cannot start the deposit, the response falls back to the sandbox URL. SDF's `https://testanchor.stellar.org/sep24` lists SRT, USDC, and native XLM only, so it is not the pitch path. A licensed EMI under Act 987 replaces the sandbox page and calls the same webhook. See `docs/DECISIONS.md`.

Direct `POST /api/demo/top-up` returns 403 unless `ALLOW_DEMO_TOPUP=1`.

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

1. **Ride.** Open the commuter screen and switch to a funded card (1001–1010). Choose MoMo, tap **Top up 50 KGHS**, and approve the sandbox prompt. The balance comes from FareEngine, with a Testnet transaction link.
2. **Validate.** Choose Bus, 3 km, the same card, **Charge tap**. The receipt shows 5.00 KGHS and 15.00 left on the daily cap.
3. Switch to Train and charge again. The receipt shows 4.00 KGHS and **Transfer discount: Applied**. Cap left is 11.00.
4. **Drive.** Press **Simulate 3.2 km / 4 min wait**. The live quote is 21.60 KGHS. Charge the card. The fare succeeds after the bus and train taps, and the driver's pending balance rises by 21.06 KGHS. **Cash out to MoMo** withdraws that balance and shows a sandbox receipt with the transaction hash.

Wallet connect on the validator and driver screens uses Stellar Wallets Kit (Varial, formerly Freighter, plus the other default wallets) on Testnet. Demo mode does not need a browser wallet.
