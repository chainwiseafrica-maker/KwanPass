> **Stale.** stale, see docs/HANDOFF.md and README.md; rewrite tracked in docs/contracts/03-docs-truth.md.

# Two-minute pitch

Stand where the projector can see the laptop. The app is already on http://127.0.0.1:5173 with Demo Control available. Use a card that still has cap room. If the card on screen is spent, open **Demo Control**, press **Pick fresh card**, then **Top up 50 KGHS**.

Say this, then click. Do not read the headings.

## 0:00 — The problem

Landing page.

> Accra riders still juggle cash and MoMo between the Aayalolo bus, the train, and a metered taxi. Drivers wait to be paid. KwanPass is one KGHS card. The cap and the transfer discount are in the contract, and the driver is paid in the same transaction.

Click **Ride**.

## 0:20 — Top up

Commuter. Card number visible, QR visible.

> This phone has no wallet. The card number is the account. I will load 50 cedis through a sandbox MoMo prompt. It is labelled test. The credit lands only after a signed webhook.

Click **50**, then **Top up 50 KGHS**. In the sandbox frame, **Approve**.

When the balance moves, point at the Stellar Expert link.

> That hash is the `top_up` on Testnet. FareEngine now custodies the KGHS.

## 0:40 — Bus

Click **Validate** in the brand path, or go back and open **Validate**. Mode **Bus**, 3 km, same card. **Charge tap**.

> Five cedis. Fifteen left on today's cap. The cap is 20, and it counts bus and train only.

Point at the receipt and the transaction link.

## 1:00 — Train, half fare

Switch to **Train**. **Charge tap** again.

> Same card, inside the hour, so the train is four cedis instead of eight. The contract measured the window from ledger time, not from this phone.

Point at **Transfer discount: Applied** and **11.00** left on the cap.

## 1:20 — Taxi, full fare, instant driver

Open **Drive**. **Simulate 3.2 km / 4 min wait**. Wait until the quote reads **21.60**. Same card. **End trip and charge card**.

> A taxi is not inside the 20-cedi cap, so this 21.60 still goes through. The driver is credited 21.06 in that same transaction. Union and platform take the rest.

Point at **Instant payout 21.06**. Then **Cash out to MoMo**.

> Cash-out withdraws that KGHS on Testnet and writes a sandbox MoMo receipt. No real mobile-money transfer.

## 1:45 — Ops

Open **Operate**. Wait until the feed shows the bus tap, the discounted train tap, and the taxi.

> Ops reads the same ledger. Fares, the cap, the split, and every tap are public on Stellar Testnet. On mainnet a licensed bank or EMI would hold the real cedis under Act 987, with an audited contract and a licensed MoMo anchor. The rules you just saw would not move.

Stop on the event feed. The Stellar Expert links are the evidence.

## If the venue Wi-Fi fails

1. On **Validate**, **Refresh snapshot** while you still have signal, then turn on **Offline mode**. Queue a bus tap and a train tap. The check is local and the receipt says **Queued**. Say: "The trotro does not have signal. The phone prices the tap now and settles when it does."
2. If the network does not return, do not pretend a transaction landed. Play the backup video. It is the same path on Testnet: top-up, bus, discounted train, 3.2 km taxi, driver cash-out, and the ops feed.
3. **Demo Control** can still top up 50 KGHS or clear a stuck offline outbox once the network returns. Run `scripts/bump-ttl.sh` on 2 December so the contract instance is alive on pitch day.

## What each click must show

| Step | On screen | Amount |
|---|---|---|
| Top up | Balance increases, Expert link | +50.00 KGHS |
| Bus | Fare charged, cap left | 5.00, cap 15.00 |
| Train | Transfer discount Applied | 4.00, cap 11.00 |
| Taxi quote | Live quote | 21.60 |
| Pay trip | Instant payout | 21.06 to the driver |
| Cash out | Sandbox receipt and Expert link | the pending balance |
| Ops | Feed contains the taps | today's revenue |
