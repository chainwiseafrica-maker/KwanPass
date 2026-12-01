> **Superseded.** Pre–unit-03 decisions dump. Current: docs/DECISIONS.md.

> **Stale.** See docs/HANDOFF.md and README.md; rewrite tracked in docs/contracts/03-docs-truth.md.

# Decisions

## 2026-11-25 — KGHS is a Stellar Asset Contract with 7 decimals

Why: fares must settle on-chain in a stable unit. The SAC gives standard
transfer semantics and a real Testnet asset.

Cost: every amount is an integer in stroops (`1 GHS = 10_000_000`). No floats.

## 2026-11-25 — Custody model

- **FareEngine** custodies the fare pool and keeps internal per-card balances.
  A top-up transfers KGHS from the payer into FareEngine and credits the card.
  A bus or train tap, and a taxi debit, transfers that KGHS from FareEngine to
  Settlement and reduces the card balance by the same amount.
- **Settlement** holds internal accrued balances per payee and pays out with
  `withdraw`, which transfers KGHS from Settlement to the recipient.
- **Taxi payouts are instant**: `pay_trip` debits the card and then calls
  `settle_instant`, which credits driver, union, and platform in the same
  transaction. Bus and train taps call `record_operator_accrual` instead, and
  the payees withdraw later.
- Time comes only from `env.ledger().timestamp()`. The day key is
  `timestamp / 86400` (UTC). Callers cannot supply a timestamp.

Why: cards are not Stellar accounts, so fares need an internal ledger. Payees
still withdraw real KGHS. Keeping the SAC tokens inside Settlement makes
`withdraw` a pull payment against an internal balance.

## 2026-11-25 — Fare economics (defaults, changeable by admin)

All values in stroops.

| Parameter | Value | Stroops |
|---|---|---|
| Daily cap per card | 20 GHS | 200_000_000 |
| Bus tap | 5 GHS | 50_000_000 |
| Train tap | 8 GHS | 80_000_000 |
| Train discount | 50% within 60 min of a bus tap | 40_000_000 effective |
| Taxi base | 10 GHS | 100_000_000 |
| Taxi per km | 3 GHS | 30_000_000 |
| Taxi per minute waiting | 0.5 GHS | 5_000_000 |

Modes on `FareEngine::tap`: `1` bus, `2` train. Any other mode is rejected.
`km` is stored on the tap event and does not change the flat bus or train fare.

Daily cap on a tap: charge `min(fare, cap - spent_today)`. The cap is never
exceeded. The last tap of the day may be partial. A tap that would charge 0
because the cap is already spent is rejected. If the card balance is below
that charge, the tap is rejected and no state changes.

`debit_for_taxi` charges the exact quoted fare. It does not count toward the
daily cap and it does not write `Spent`. A taxi is rejected only when the card
is blocked, the caller is not the linked taxi contract, the amount is not
positive, or the card balance is below the fare. A taxi quote is not partial.

## 2026-11-26 — Daily cap is bus and train only

The 20 GHS cap limits bus and train taps. A taxi fare is charged in full from
the card balance and does not reduce the cap remaining for later taps. A
metered ride can therefore exceed 20 GHS after the bus and train allowance
is already spent. This is a product decision from the team, not an oversight:
a metered trip is priced by distance and waiting time, so capping it would
block long rides outright.

The public demo keeps cards 1001 through 1040. On load the app moves to the
next card that still has room for a bus fare plus a discounted train fare.
When all forty are spent, the screen says the cap resets at 00:00 UTC. The
contract rule is unchanged: the day key is `timestamp / 86400`.

The 50% train discount applies when a train tap on a card happens at ledger
time `t` and that card has a bus tap at `t0` with `t >= t0` and
`t - t0 <= window_secs` (default 3600). The window is measured from the latest
bus tap only. `LastBus` is temporary storage; if it expires, the discount does
not apply, which is the safe direction. `Bal` and `Spent` are persistent and
their TTL is extended on every write.

## 2026-11-26 — Payout split

Bus and train store operator 9,000 bps, driver 0, union 100, platform 150.
Those weights sum to 9,250. `set_split` rejects a total above 10,000 and
accepts a total at or below 10,000. Settlement floors each leg, then adds
every leftover stroop to the operator. The leftover is the unpaid 750 bps
plus any division dust, so:

```
operator + driver + union + platform == amount
```

On a fare that divides evenly, the operator receives 9,750 bps. A 5.00 GHS
bus fare pays the operator 4.875 GHS, the union 0.05, and the platform 0.075.

Taxi stores 0 / 9,750 / 100 / 150 on the driver identity. The driver leg is
the full driver share. Division dust still goes to the operator argument.
`pay_trip` passes the stored operator as that argument. The setup script sets
that operator to the driver account, so the driver receives the 9,750 bps
plus any dust. A 21.60 GHS taxi credits the driver 21.06 GHS.

Bus and train accrual requires `driver_bps == 0`, because that call has no
driver address. The taxi split is a second `set_split` record.

## 2026-11-26 — Who may call what

Constructors do not require auth. They run once at deploy.

Privileged admin calls require the stored admin: `set_cfg`,
`register_validator`, `set_card_blocked`, `set_taxi_tariff`, `set_split`,
`set_union`, `set_callers`, `set_tariff`, `set_operator`.

`tap` requires the validator signature and an active registration.
`top_up` requires the payer signature and pulls KGHS from that payer. Any
funded payer may top up a card, because they pay their own tokens.
`pay_trip` requires the driver signature.
`withdraw` requires the recipient signature.

`debit_for_taxi` accepts only the taxi contract stored by `set_taxi_tariff`.
`settle_instant` and `record_operator_accrual` accept only the FareEngine and
TaxiTariff addresses stored by `set_callers`. Those two setters exist because
FareEngine, TaxiTariff, and Settlement refer to each other and cannot all
appear in every constructor. The deploy script links them after all three
contracts exist.

Settlement also stores the union address (`set_union`) and the platform
address (constructor). `set_split` carries the four basis-point weights, not
the union address.

## 2026-11-26 — Workspace excludes the old pass contract

`contracts/kwanpass` stays in the tree and is not edited. It is excluded from
the Cargo workspace. It depends on `soroban-sdk` 30.0.0, and Cargo cannot
resolve that together with the Testnet pin `=30.0.0-rc.1` used by the fare
contracts. `cargo test --workspace` therefore runs the three fare contracts
only.

## 2026-11-26 — Token and rounding

KGHS on Testnet is the built-in Stellar Asset Contract for a classic issued
asset, not a custom token contract. Tests use a SEP-41 token that implements
the same transfer and balance interface.

Taxi fare, shared by `quote` and `pay_trip`:

```
base + per_km * metres / 1000 + per_min_wait * wait_secs / 60
```

Division truncates toward zero. A replayed `trip_hash` is rejected by
TaxiTariff and by `settle_instant`.

## 2026-11-26 — Offline taps are priced when they sync

A validator may queue taps with no network. `tap_batch` does not take a
client timestamp. The only clock is `env.ledger().timestamp()` at the moment
the batch is included: the cap day is `timestamp / 86400`, and the bus-to-train
window is measured from `LastBus` to that same timestamp.

Why: a phone clock can be moved to dodge the cap or to stretch the discount.
Pricing at sync time checks every validator, online or not, against one ledger
clock. Two taps in one batch share that timestamp, so a bus tap followed by a
train tap in the same batch is inside the window. A tap queued on a previous
day is charged against the cap of the day it syncs.

The idempotency key is persistent `TapSeen(validator, client_seq)`, with
`extend_ttl` on every read and write. The first time a key is seen, the
contract decides it (charged, blocked, short balance, cap, or bad mode) and
stores the key. A later copy of that `client_seq`, in the same batch or a
later one, returns Duplicate and does not charge again.

One batch is one validator, so it is one operator. The contract sums the
charged rows and calls `record_operator_accrual` once with that sum. Rows that
are not charged add nothing, and a zero sum does not call Settlement.

## 2026-11-26 — A late sync cannot exceed one day's cap

Offline taps have no client timestamp. `tap_batch` prices every row with
`env.ledger().timestamp()` at inclusion. The cap day is that timestamp
divided by 86400.

A batch that contains more bus and train value than `daily_cap` charges
until the cap is met and returns CapReached for the rest. Those rows are
stored under `client_seq`. Sending the same sequence again, including on a
later day, returns Duplicate and does not charge. A later batch with new
sequence numbers is priced on the ledger day it is included. That day has
its own `daily_cap`, and the batch stops there too. Two included days
therefore settle at most two caps. They never put one day's rides on top of
a cap that is already spent.

The offline snapshot on the phone is a pre-check. A stale snapshot can
queue taps the contract later rejects, or can hold taps past UTC midnight.
A validator that syncs before the ledger day changes spends the cap of the
day the rides were queued. A validator that syncs after midnight spends the
new day's cap instead. In both cases the included day cannot be charged
above `daily_cap`. The contract does not accept a phone clock, because that
clock can be moved to stretch the cap.

`MAX_BATCH` is 40. A longer vector is rejected before any row is charged.
The heavy case is a distinct card on every row, bus mode. The host meter for
that case is 37,522,168 instructions, 7,411,231 memory bytes, 381 counted
footprint entries (memory reads plus writes), 167 writes, 21,036 write bytes,
and 7,800 event bytes. Forty-two rows reach 399 on that footprint meter.

A Testnet simulation of the same 40-row batch, then a submitted transaction,
used 68,326,067 instructions, 21,316 write bytes, 144 disk-read bytes, and a
footprint of 47 read-only plus 166 read-write entries (213). Caps are
400,000,000 instructions, 400 footprint entries, 200 writes, 132,096 write
bytes, and 16,384 event bytes. The live write set is the tight limit. Forty
leaves about 30 write entries free. The transaction hash is in `docs/TESTNET.md`.

## 2026-11-26 — Cedi collection stays with a licensed EMI

A top-up credits a card only after `POST /api/webhooks/payment` passes an
HMAC-SHA256 check over `timestamp.body` and the timestamp is within five
minutes. The store is keyed by `payment_ref`, so a replay returns 200 and
does not call `top_up` again. The relayer key that signs `FareEngine::top_up`
stays on the server. Cash-out calls `Settlement::withdraw` for the driver or
operator, then records a payout reference.

The checkout shipped for the pitch is a sandbox. It is labelled SANDBOX / TEST.
It imitates an MTN MoMo approve screen and a test-card token, then signs the
webhook itself. SDF's public Testnet anchor at `https://testanchor.stellar.org`
was checked on 26 Nov 2026. Its SEP-24 `/info` enables deposits for SRT, USDC,
and native XLM only. It does not custody KGHS, so a deposit there would not
credit a KwanPass card. `ANCHOR_SEP24_URL` remains available: when that anchor
can start an interactive KGHS deposit, initiate returns that URL; otherwise it
falls back to the sandbox.

What a licensed institution replaces, under the Payment Systems and Services
Act, 2019 (Act 987): an EMI or partner bank holds the cedi float, collects
MoMo or card payments on its own licence, and notifies this API with the same
signed webhook. The relayer then calls `FareEngine::top_up`. Cash-out is the
reverse. `withdraw` moves KGHS to the driver or operator account, and the EMI
pays the matching cedis to their MoMo wallet. The sandbox receipt is the
stand-in for that payout instruction. KwanPass does not hold customer cedis.
