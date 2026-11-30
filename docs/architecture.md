# Architecture

What is on `main`. The README has the short diagram. This page is the Testnet sequence those boxes run. History is not a service: `packages/kwanpass-clients/src/history.ts` reads Soroban RPC `getEvents` and keeps `MAX_HISTORY_DAYS = 7`. There is no indexer.

```mermaid
flowchart LR
  rider[Commuter PWA passkey]
  val[Validator PWA device key]
  drv[Driver PWA]
  anchor[services/anchor SEP-24]
  pay[Paystack test mode]
  gw[services/gateway]
  fare[FareEngine]
  taxi[TaxiTariff]
  settle[Settlement]
  kghs[KGHS SAC]

  rider -->|SEP-24 deposit memo equals card| gw
  gw -->|open deposit| anchor
  anchor --> pay
  pay -->|test MoMo or card, no real cedis| anchor
  anchor -->|KGHS payment| gw
  gw -->|top_up_ref| fare
  val -->|tap_seq or tap_batch| gw
  gw -->|allowlisted relay| fare
  fare -->|record_operator_accrual| settle
  drv -->|authorize_tap then pay_trip| gw
  gw --> taxi
  taxi -->|debit_for_taxi| fare
  taxi -->|settle_instant| settle
  drv -->|withdraw or SEP-24 withdraw| gw
  gw --> settle
  settle -->|SEP-24 withdraw| anchor
  fare --> kghs
  settle --> kghs
```

Network passphrase `Test SDF Network ; September 2015`. RPC `https://soroban-testnet.stellar.org`. Contract ids are the README table and `apps/web/public/kwanpass.staging.json`. `contracts/kwanpass` is not deployed and is not in the Cargo workspace.

The PWA splits by job. `/` and `/fares` and `/start` are public. A rider uses `/card`, `/card/trips`, and `/wallet`. Staff jobs open from `/staff`: `/validator`, `/driver`, and `/ops` with Settlement, Cards, and System. `/commuter` redirects to `/card`. Fares on `/fares` are read with `readCfg` and `readTariff`. Contract links stay on `/ops/system`. Receipts keep a short hash and a Stellar Expert link.

## Top up

The rider creates a passkey smart account. The gateway deploys only the wasm hashes in `services/gateway/src/main.ts`, then `bind_card` attaches a card id. The gateway, acting as the SEP-24 wallet, opens a deposit with memo id equal to the card. The anchor's interactive page uses Paystack test mode. `cashOutReady` in `services/anchor/src/cash.ts` turns the withdraw leg on only when the Paystack key starts with `sk_test_` and `ISSUER_SECRET` matches `^S[A-Z2-7]{55}$`. Paystack does not move cedis. The anchor pays KGHS on Testnet. The gateway pool watcher credits the card once with `FareEngine.top_up_ref`. The same payment ref does not credit again (`top_up_ref_credits_once_per_payment_ref`).

## Tap

A validator phone signs `tap_seq` (online) or `tap_batch` (offline queue, at most 37). Thirty-eight distinct bus taps plus the legacy persistent `TapSeen` read exceed the 400-entry footprint cap (`MAX_BATCH` in `contracts/fare_engine/src/lib.rs`). The gateway sponsors only the functions in `policyFromConfig` (`services/gateway/src/policy.ts`): on FareEngine that is `tap_seq`, `tap_batch`, `owner_block_card`, `owner_withdraw`, `owner_set_recovery`, `ops_set_card_blocked`, `ops_set_validator_active`, and `ops_refund`. Fees go through OpenZeppelin Channels. The browser never holds the sponsor key.

Bus is a flat fare. Train is half inside 60 minutes of a bus tap on that card, measured by ledger time. The day key is `timestamp / 86400`. The default cap is 20 GHS. The tap that crosses the cap charges the remainder. A later bus or train tap that UTC day succeeds and charges 0 (`cap_remainder_charges_the_rest_then_the_next_tap_is_free`). A taxi does not spend the cap (`taxi_debit_skips_the_daily_cap`). Charged bus and train value accrues to the operator on Settlement. Web NFC (`apps/web/src/nfc.ts`) and the QR scanner are the card readers. NTAG 424 SUN is not implemented.

## Taxi

`pay_trip` requires the driver and a card that has an owner. The owner signs `authorize_tap`, or an admin signs `bind_tap` for an allowlisted driver. Either grant is one debit. A card with no owner cannot be debited (`stranger_signature_must_not_debit_a_card`, `ownerless_card_is_not_debitable_by_an_allowlisted_driver`). The relay allowlist includes `pay_trip` and `authorize_tap`. It does not include `bind_tap`. The relay and `load_fare` both refuse `pay_trip` above 200,000 metres or 7,200 wait seconds (`MAX_TRIP_METRES` and `MAX_TRIP_WAIT_SECS` in `contracts/taxi_tariff/src/lib.rs`). The TaxiTariff wasm at the README id is `b2a44dee203710a9a6dae4ab14c4f0924432476b237ca289d2f45ec089858125` (upgrade `a70fb1927e0d8ed3e80d66e42efa3bfba08fd6a541fba9b7f34b3bdbaaa1ba12`, 29 Nov 2026), which includes that check. TaxiTariff then calls `debit_for_taxi` and `settle_instant` in the same transaction.

## Withdraw

The driver or operator calls Settlement `withdraw` or `withdraw_amount`. Both are on the relay allowlist. The SEP-24 withdraw page is on the anchor. It runs only when `cashOutReady` is true: a Paystack key that starts with `sk_test_`, and an `ISSUER_SECRET` that matches `^S[A-Z2-7]{55}$`. It does not send real cedis. The receipt fix for that path landed with `#47`. See `docs/contracts/01-sync-and-redeploy.md`.

## Upgrade

All three live contracts export `upgrade`, admin only. FareEngine, TaxiTariff, and Settlement each test `upgrade_is_admin_only`. There is no timelock. `docs/SECURITY.md` says `upgrade` is admin-only.
