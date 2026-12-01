# Decisions

Living product decisions. Older wording that described the removed payment API or the removed FareEngine entry points is in `docs/archive/DECISIONS-pre-03.md`.

## 2026-11-25 — KGHS is a Stellar Asset Contract with 7 decimals

Fares settle on-chain in stroops (`1 GHS = 10_000_000`). No floats.

## 2026-11-25 — Custody model

- **FareEngine** custodies the fare pool and keeps internal per-card balances. A top-up transfers KGHS from the payer into FareEngine via `top_up_ref` and credits the card once per payment ref.
- **Settlement** holds internal accrued balances per payee and pays out with `withdraw`.
- **Taxi payouts are instant**: `pay_trip` debits the card and then calls `settle_instant`. Bus and train taps call `record_operator_accrual`; payees withdraw later.
- Time comes only from `env.ledger().timestamp()`. The day key is `timestamp / 86400` (UTC).

## 2026-11-25 / 29 — Fare economics

Defaults, in stroops:

| Parameter | Value |
|---|---|
| Daily cap (bus/train) | 20 GHS |
| Bus | 5 GHS |
| Train | 8 GHS |
| Train after a bus within 60 min | 4 GHS |
| Taxi | `10 + 3 per km + 0.5 per waiting minute` GHS |

The 20 GHS cap is bus and train only. Cap remainder then a free tap: the tap that crosses the cap charges what is left; a later bus or train that UTC day succeeds and charges 0. A taxi is charged in full and does not write `Spent`.

## 2026-11-26 — Payout split

Bus/train default 9,000 / 0 / 100 / 150 bps. Settlement adds unpaid bps and dust to the operator. Taxi default 0 / 9,750 / 100 / 150. A split is rejected only when the four weights sum to more than 10,000 bps.

## 2026-11-26 / 29 — Who may call what

`tap_seq` and `tap_batch` require an active validator. `top_up_ref` requires the payer. `pay_trip` requires the driver and a card owner grant (`authorize_tap` or admin `bind_tap`). `withdraw` requires the recipient. `upgrade` is admin-only. Cross-contract callers are pinned after deploy.

## 2026-11-26 — Workspace excludes the old pass contract

`contracts/kwanpass` stays in the tree and out of the Cargo workspace.

## 2026-11-26 / 29 — Offline taps and batch size

`tap_batch` has no client timestamp. Pricing uses ledger time at inclusion. A repeated `client_seq` inside the six-day window returns Duplicate. `MAX_BATCH` is 37: thirty-eight distinct cards plus the legacy persistent `TapSeen` read exceed the 400-entry footprint cap.

## 2026-11-26 / 30 — Cedi collection

Top-up is SEP-24 through `services/anchor` with Paystack test mode (no real cedis). The gateway pool watcher credits with `top_up_ref` after the chain payment succeeds. A licensed EMI on mainnet would custody the cedi float under Act 987; KwanPass does not hold customer cedis.

## 2026-11-29 — Removed FareEngine entry points

Callers use `tap_seq`, `tap_batch`, and `top_up_ref`. The old single-shot fare and top-up entry points are gone from the wasm.

## 2026-11-29 — Public validator enrolment

Stays off unless `DEMO_VALIDATOR_ENROL=1`.

## 2026-11-30 — Passkey, KYC, and roles

Rider and driver share one passkey; the role lives on the device. Rider check (mobile number + Ghana Card) runs on the first top-up. Driver check is required before the meter and before a payout. Caps in the KYC UI are off-chain demo placeholders.
