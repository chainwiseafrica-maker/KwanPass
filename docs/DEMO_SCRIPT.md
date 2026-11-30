# Two-minute product demo

This is a two-minute narrated walkthrough with prepared devices and, where needed, recorded transaction waits. A fresh passkey, payment, and several ledger confirmations can take longer than two minutes live. Keep the waits visible or identify the recording; never claim a pending payment has landed. Testnet and Paystack test mode only: no real cedis.

## Before the clock

- Open the PWA on a passkey-capable HTTPS origin. Prepare separate rider and driver sessions, an enrolled validator, and an authorized operator. Driver identity checks must already pass. Public validator enrolment may be disabled; arrange enrolment with the lead before rehearsal.
- Use a rider-owned card with no bus/train spend today and sufficient balance. The script assumes the published defaults: bus GHS 5, train GHS 8 (GHS 4 after a bus within an hour), cap GHS 20, and a 3,200-metre taxi with 240 waiting seconds at GHS 21.60. Read the actual fares first; do not promise these numbers if configuration has changed.
- Record `/start` onboarding before the timed run: **I'm riding**, phone number, **Create passkey**, **Create my card**, **Add money**. The first top-up requires the rider check; use test Ghana Card `GHA-000000001-0`. The driver completes their own test check and details on the driver path.
- Historical builds expose a dock button called **Network**. That sheet does not top up by itself. This checkout no longer contains the dock component; the walkthrough uses `/start` and `/card` and requires no dock.
- For a rehearsal balance, use the optional seed below. A seed credit is separate from a Paystack payment and must be described as such. It does not create or bind the card, clear today's cap, grant a taxi debit, or reset a ride sequence.

## 0:00–0:20 — One card, one passkey

Show the prepared `/start` passkey clip, then `/card` on the rider phone.

> “An Accra commute can involve a bus, a train, and a taxi. KwanPass gives the rider one KGHS balance. This passkey signs the rider in and owns the card.”

## 0:20–0:40 — SEP-24 top-up

On `/card`, choose **50**, then **Add GHS 50**. Complete the rider check if requested, then retry the top-up. The SEP-24 interactive page opens: choose **Mobile money**, **MTN**, test MoMo **0551234987**, and a receipt email; submit the payment form. Test MoMo approves automatically. If the anchor asks again for the rider check, enter the same test identity there.

> “Paystack is in test mode. The anchor sends KGHS on Stellar Testnet; the gateway watches the payment and credits this card once through `top_up_ref`.”

Return to the card and wait for the confirmed credit receipt and transaction link. An anchor completion or a changed balance alone is not proof of this payment's credit. Use **Reopen the payment window** for an unfinished payment instead of starting another one.

## 0:40–1:00 — Bus, then discounted train

On the enrolled phone, open `/validator`, choose **Bus**, then **Scan code** and scan the rider's **Show card code** on `/card`. Press **Charge tap** (`data-testid="tap-submit"`). Show the receipt. Select **Train**, present the same card again, then **Charge tap**.

> “Five cedis for the bus; four for the train within an hour. The contract uses ledger time. Together they spend nine of the twenty-cedi bus and train cap.”

Web NFC is an alternative on supported devices. For a same-phone rehearsal, **Type number** → **Use the card on this phone** presents the saved card; typing a number alone does not enable a charge.

## 1:00–1:35 — Taxi after the rider's grant

On the signed-in driver's `/driver`, scan the rider card. Expand **Meter controls**, set **Metres** to `3200` and **Wait seconds** to `240`. This is a prepared meter example; do not describe it as a GPS journey. Press **Request rider approval**. The rider scans that request QR on their own phone, reviews the driver and quote, signs in if needed, checks the acknowledgement, and presses **Authorize this driver once**.

Wait for **Driver authorized**: the rider has signed `authorize_tap`. Return to the driver and press **Charge GHS 21.60**, which calls `pay_trip`. Show the receipt and its transaction link.

> “The rider grants one debit. This Testnet grant does not lock the amount or expire with the trip. The taxi fare comes from the balance, outside the bus and train cap; Settlement credits the driver's share in the same transaction.”

At the default split that is GHS 21.06 pending for the driver. It is an earnings credit, not yet a transfer to a mobile-money wallet.

## 1:35–1:50 — Withdraw earnings

Open **Payout** (`/driver/payout`), press **Withdraw**, then **Withdraw all …** and confirm with the driver's passkey. Show the receipt and transaction link.

> “Settlement `withdraw` moves the driver's pending KGHS into the driver's own wallet on Testnet.”

This screen is a wallet withdrawal. The anchor also has a gated SEP-24 withdraw flow in test mode; the current driver screen does not offer a MoMo cash-out button. Do not claim this click sends cedis.

## 1:50–2:00 — Ops and close

Open `/ops` with the prepared operator session. Show today's activity, then `/ops/settlement` if the split is needed.

> “The rider, driver, and operator see receipts from the same ledger. This is a working Testnet prototype. A live service needs transport and licensed payment partners, field testing, and independent security review.”

## Optional repeatable rehearsal seed

Use Node 22 and Stellar CLI 30.0.1. Read the selected deployment's public `FARE_ENGINE` from local `.env.testnet`. The default signing identity is `pool` in `.stellar-cli`; it must already have Testnet XLM and KGHS. Friendbot funds XLM only. Use an existing Testnet deployment and funded identity; this task does not run setup or redeploy.

Set `DEMO_CARD` to the card just created in the PWA; keep the same `DEMO_NAME` for every rerun of that seed:

```bash
DEMO_CARD=1234567 DEMO_NAME=pitch-rider node scripts/seed-demo.mjs
DEMO_CARD=1234567 DEMO_NAME=pitch-rider node scripts/seed-demo.mjs
```

Replace `1234567` with your actual card. `DEMO_AMOUNT` defaults to `500000000` stroops (50 KGHS); `DEMO_SOURCE` selects a local identity name. Shell values override `.env.testnet`. No secret is accepted as an identity argument. The script pins the Testnet RPC and passphrase.

The payment ref hashes the network, FareEngine, demo name, and card. It deliberately excludes the amount: changing the amount does not refill an already seeded card. Each run simulates `top_up_ref` against persistent on-chain `PayRef`; a duplicate returns `already-credited` without submitting a transaction, even in a new process. A fresh ref submits once and reports a transaction hash when the CLI supplies it. A concurrent submit is still protected by `top_up_ref`. Keep the name and deployment fixed; a new name or card is a new seed. After a Testnet reset or archival, inspect/restore state with the lead before seeding again.

No live seed was run for this unit. If rehearsing live, record both runs and balances in `PROGRESS.md`; the second must not increase the balance. The seed does not prove the Paystack path. Contract `01`'s live drive remains lead-only.

## If Wi-Fi fails

Play an identified backup recording of these same screens and receipts. A queued offline tap is not a confirmed settlement. Optional offline rehearsal uses **More on this phone**, a previously refreshed snapshot, and the queue; sync after reconnection. The contract prices queued taps at sync using its then-current state. Do not promise the local estimate or phone time is the final fare. Ask the lead to verify contract TTLs before pitch day.
