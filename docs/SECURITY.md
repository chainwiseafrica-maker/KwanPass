> **Stale.** See docs/HANDOFF.md and README.md; rewrite tracked in docs/contracts/03-docs-truth.md.

# Security

KwanPass on Testnet is a custodial fare ledger. A card is a number inside FareEngine, not a Stellar account. The KGHS tokens for every card sit in the FareEngine contract. Settlement holds the KGHS that has been charged and pays it out with `withdraw`. This note is the audit of that design for the 4–5 December 2026 pitch.

## Threat model

| Actor | Can do | Must not do |
|---|---|---|
| Commuter | Read a card balance and history. Start a sandbox top-up. | Move another card's KGHS. Set fares. |
| Validator | Sign `tap` and `tap_batch` for a registered device. Queue taps offline. | Charge a card without a signature. Invent the time of day. Replay a `client_seq`. |
| Driver | Sign `pay_trip` and withdraw their own pending balance. | Withdraw the operator, union, or platform balance. |
| Operator / admin | Set fares, the cap, the tariff, validators, and the split. Withdraw the operator balance. | Set a split whose weights sum to more than 10,000 bps. |
| Gateway | Sponsor an allowlisted contract call. Register a validator only when an admin turns enrolment on. | Enrol a stranger while enrolment is closed. Sponsor `tap` or `top_up`. |
| Stranger | Read public contract state and Testnet transactions. | Call an admin function, settle, or debit a card. |

The pool account is the relayer that pays `top_up`. Its secret stays in the server environment. The browser never receives a seed.

## On-chain

Checked against the source in `contracts/fare_engine`, `contracts/taxi_tariff`, and `contracts/settlement`.

- Every state-changing function checks the caller. Admin functions compare the signer with the stored admin. `tap_seq` and `tap_batch` require the validator and an active registration. `top_up_ref` requires the payer, who also supplies the KGHS, and credits a payment ref once. `pay_trip` requires the driver and a card that has an owner: the holder must have authorized that driver, or the holder is the signer. A card with no owner cannot be debited. `withdraw` requires the recipient. `debit_for_taxi` accepts only the linked taxi contract. `settle_instant` and `record_operator_accrual` accept only the linked FareEngine and TaxiTariff.
- Amounts use checked integer arithmetic. There is no floating point. `1 GHS = 10_000_000` stroops.
- A split is rejected only when the four weights sum to more than 10,000 bps. A lower total is accepted. Each leg is floored, and every leftover stroop is added to the operator leg, so the four legs still add up to the fare. The bus record sums to 9,250 and the unpaid 750 bps go to the operator.
- Time comes from `env.ledger().timestamp()` only. No function takes a timestamp. The cap day is `timestamp / 86400`. A bus-to-train discount uses that same clock. Offline taps are priced when `tap_batch` is included, not when the phone queued them.
- The daily cap applies to bus and train only. `debit_for_taxi` does not write `Spent`. A taxi is charged in full or not at all.
- A late `tap_batch` is priced on the ledger day it is included. One included day cannot charge a card more than `daily_cap`. Repeating a `client_seq` does not charge again. See `docs/DECISIONS.md`.
- `Bal`, `Spent`, and `TapSeen` are persistent. Each write extends the TTL, and a later read extends it again. Settlement `Pending` balances do the same. `LastBus` is temporary on purpose: if it expires, the discount does not apply.
- A repeated `client_seq` returns Duplicate and does not charge again. A repeated `trip_hash` is rejected by TaxiTariff and by `settle_instant`.
- `tap_batch` stops at 40 rows, before the Testnet footprint cap.

No contract change was required for the pitch deployment. The contracts have no upgrade entry point, so a wasm change would be a new deployment and would break the stored cross-contract addresses. The canonical ids in `docs/TESTNET.md` stay in place.

Two TTL details are accepted for this deployment:

- A split record and a trip-hash record extend their TTL when they are written. A later read that only rejects a replay does not extend the trip-hash TTL again. The write bump is 30 days, which covers the pitch.
- Instance storage (admin, config, linked contract addresses) is bumped for 7 days on every call, including reads such as `balance`, `quote`, and `pending`. Run `scripts/bump-ttl.sh` on 2 December 2026 so the 4–5 December pitch is inside that window.

## Off-chain

The gateway (`services/gateway`) holds the admin key and the pool key. The browser does not.

- Relay bodies are checked before a fee is paid. The allowlist is `tap_seq`, `tap_batch`, owner and ops calls, `pay_trip`, `authorize_tap`, and settlement withdraws. `tap` and `top_up` are not sponsored.
- Public validator enrolment is off unless `DEMO_VALIDATOR_ENROL=1`. With that unset, `GET /api/validators/status` reports `enrolmentOpen: false` and `POST /api/validators/enrol` returns 503.
- The pool watcher credits a KGHS payment with `top_up_ref` only after RPC `getTransaction` reports success. A failed or timed-out submit leaves the Horizon cursor where it is.
- Posts are limited per client address. Behind the proxy the address is taken from the trusted hop of `X-Forwarded-For`, not the left-most client-supplied value.
- CORS echoes `Access-Control-Allow-Origin` only for origins on the allowlist. Local development uses the Vite proxy so the page and `/api` share an origin. There is no `*` origin.

## Custodial model

Loading a card is stored value. FareEngine's internal balance is the spendable record. The SAC tokens move from the payer to FareEngine on `top_up`, from FareEngine to Settlement on a tap or taxi debit, and from Settlement to the payee on `withdraw`. A blocked card can still receive a top-up. It cannot tap or pay a taxi until an admin or ops clears the block.

A blocked card cannot `owner_withdraw`. The owner may store one recovery address with `owner_set_recovery` only while the card is open. A stranger, ops, or the admin cannot set it. After the block, that call returns `CardBlocked`. `ops_refund` (ops or the admin) then sends the whole balance to the stored address, zeroes the balance, and emits `CardRefund`. The call has no destination argument. A missing recovery address returns `NotRegistered` (code 9, the same code as an unknown validator). A second refund returns `InvalidAmount`. The gateway allowlist does not sponsor `owner_set_recovery` or `ops_refund`. The live Testnet wasm is not upgraded, so the deployed FareEngine still pays `owner_withdraw` on a blocked card.

Losing the relayer or admin keys on Testnet means losing control of that deployment. The KGHS there is not cedi.

## Testnet shortcuts and the mainnet path

This deployment is Testnet only.

- Demo identities sign for the commuter, validator, driver, and operator. A mainnet rider does not hand a seed to the page. The relayer key stays at the licensed institution.
- The checkout is a sandbox labelled SANDBOX / TEST. It does not move MTN MoMo or a bank card. SDF's public Testnet anchor does not custody KGHS.
- Cash-out submits `withdraw` and then writes a sandbox receipt. It does not pay a real MoMo wallet.
- The validator's offline switch is a demo of a dead network. The phone still prices taps from the last ledger snapshot.

Mainnet, under the Payment Systems and Services Act, 2019 (Act 987):

- A licensed bank or EMI custodies the cedi float that backs KGHS. KwanPass does not hold customer cedis.
- The contracts are audited before they hold value, and the admin for fares and blocks sits with that institution.
- MoMo and card top-up go through a licensed anchor (SEP-24). The anchor notifies this API with the same HMAC webhook. The relayer then calls `FareEngine::top_up`.
- Cash-out is the reverse: `withdraw` moves KGHS to the driver or operator account, and the EMI pays the matching cedis to their MoMo wallet.
- Validators on the vehicle read a card over NFC. The web QR flow is the stand-in for that reader.
