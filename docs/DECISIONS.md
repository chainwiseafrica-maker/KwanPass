# Decisions

## 2026-11-25 — KGHS is a Stellar Asset Contract with 7 decimals
Why: fares must settle on-chain in a stable unit; the SAC gives us standard
transfer/mint/burn semantics and a real testnet asset.
Cost: every amount is an integer in stroops (`1 GHS = 10_000_000`). No floats.

## 2026-11-25 — Custody model
- **FareEngine** custodies the fare pool and keeps internal per-card balances.
- **Settlement** holds internal accrued balances per payee and pays out with
  `withdraw`.
- **Taxi payouts are instant**: a taxi trip credits the split immediately.
Why: cards aren't Stellar accounts, so fares need an internal ledger; payees
still get real on-chain withdrawal.
Cost: two internal balance ledgers to keep consistent; Settlement is now a
trusted component.

## 2026-11-25 — Fare economics (defaults, changeable)
All values in stroops.

| Parameter | Value | Stroops |
|---|---|---|
| Daily cap per card | 20 GHS | 200_000_000 |
| Bus tap | 5 GHS | 50_000_000 |
| Train tap | 8 GHS | 80_000_000 |
| Train discount | 50% within 60 min | 40_000_000 effective |
| Taxi base | 10 GHS | 100_000_000 |
| Taxi per km | 3 GHS | 30_000_000 |
| Taxi per min wait | 0.5 GHS | 5_000_000 |

Daily cap semantics: a tap charges at most `cap - spent_today`, so the cap is
never exceeded and the final tap may be partial. The cap resets when the ledger
day (UTC, `timestamp / 86400`) changes.

## 2026-11-25 — Payout split and rounding
| Party | Share | Basis points |
|---|---|---|
| Operator | 90% | 9000 |
| Driver | 0% | 0 |
| Union | 1% | 100 |
| Platform | 1.5% | 150 |
| Remainder → operator | 7.5% | 750 |

Declared shares total 9250 bps. Any remainder after integer division goes to the
**operator**, making the effective operator share 9750 bps. Invariant every
implementation and test must hold:

```
operator + driver + union + platform == total
```

Never distribute by repeated percentage multiplication without a remainder step.

## 2026-11-25 — Three contracts, built by Cursor
`Settlement`, `FareEngine` and `TaxiTariff` do not exist yet and are built by
Cursor, not by the OpenCode agent. `contracts/kwanpass` is frozen and must not be
modified — it is the pass contract and unrelated to fare logic.

## Open questions for Cursor to confirm
1. **Discount window origin** — assumption: the 50% train discount applies when
   a train tap occurs within 60 minutes of a preceding **bus** tap on the same
   card. If the window should instead start from the train tap or from the first
   tap of the day, this must be corrected.
2. **Driver share is 0%** — this conflicts with the demo requirement to "check
   the instant driver payout", which would show zero. Either drivers are paid
   out-of-band by the operator, or the split needs revisiting. Currently
   implemented as written: 0%.
