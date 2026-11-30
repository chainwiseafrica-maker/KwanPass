# Two-minute pitch

Stand where the projector can see the laptop. The app is already on http://127.0.0.1:5173 (or the live qns7 host). Use a rider-owned card with cap room and a balance that covers a bus, a discounted train, and a taxi. Testnet and Paystack test mode only: no real cedis.

Say this, then click. Do not read the headings. The dock button is labelled **Network**; the sheet is **Network status**. The validator button is still labelled **Charge tap**.

## 0:00 — The problem

Landing page.

> Accra riders still juggle cash and MoMo between the Aayalolo bus, the train, and a metered taxi. Drivers wait to be paid. KwanPass is one KGHS card. The cap and the transfer discount are in the contract, and the driver is paid in the same transaction.

Open **Get your card** or go to `/start` if the rider still needs a passkey and a bound card.

## 0:20 — Top up

On `/card`, choose an amount, then start the top-up. Complete the rider check if asked (demo Ghana Card `GHA-000000001-0`). Paystack test mode opens through SEP-24: test MoMo or test card, no real cedis.

> The passkey owns the card. Paystack is test mode. The anchor pays KGHS on Testnet; the gateway watches the payment and credits this card once with `top_up_ref`.

Wait for the credit receipt and Stellar Expert link for that payment. An anchor “complete” or a balance bump alone is not proof.

## 0:40 — Bus

Open `/validator`. Mode **Bus**, present the rider card (scan code or NFC). **Charge tap**.

> Five cedis. Fifteen left on today's cap. The cap is 20, and it counts bus and train only.

## 1:00 — Train, half fare

Switch to **Train**. **Charge tap** again.

> Same card, inside the hour, so the train is four cedis instead of eight. The contract measured the window from ledger time, not from this phone.

## 1:20 — Taxi, after the rider grant

Open `/driver`. Set a prepared meter (for example 3,200 m and 240 wait seconds → 21.60). **Request rider approval**. The rider authorizes once (`authorize_tap`). Driver presses the charge control (`pay_trip`).

> The taxi is outside the 20-cedi bus-and-train cap. Settlement credits the driver's share in that same transaction.

Open driver payout and withdraw pending KGHS to the driver's wallet on Testnet. Do not claim that click sends real MoMo cedis.

## 1:45 — Ops

Open `/ops` with a prepared operator session.

> Ops reads the same ledger. Fares, the cap, the split, and every tap are public on Stellar Testnet.

## If the venue Wi-Fi fails

1. On **Validate**, refresh the snapshot while you still have signal, then queue offline. Say the phone prices a local estimate and settles when signal returns.
2. If the network does not return, play an identified backup recording of the same path. Do not pretend a pending payment landed.
3. Open **Network** (Network status) to clear a stuck offline outbox once the network returns. Run `scripts/bump-ttl.sh` on 2 December so the contract instance is alive on pitch day.

## What each click must show

| Step | On screen | Amount |
|---|---|---|
| Top up | Credit receipt + Expert link for that payment | +chosen KGHS |
| Bus | Fare charged, cap left | 5.00, cap 15.00 |
| Train | Transfer discount applied | 4.00, cap 11.00 |
| Taxi | Rider grant then `pay_trip` receipt | 21.60, driver share 21.06 |
| Withdraw | Pending KGHS to driver wallet | the pending balance |
| Ops | Feed contains the taps | today's activity |

Contract `05` may replace this script again. Keep it accurate if you touch it.
