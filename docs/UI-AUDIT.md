# KwanPass web UI audit — 27 November 2026

Reviewed in the browser at 1440, 1280, 1024, 768, 390, and 360. Screenshots from that pass are named `audit/<page>-<width>.png`. Each item below was fixed on `feat/production-ui`.

## Findings

1. **Network status sheet could not be closed.** Opening Network tools pinned a side panel over Pending settlement and the stat cards. There was no close control, no backdrop, and no Esc path. It also showed the raw network passphrase, a raw ledger timestamp, a card field, and a pool top-up note.
   - Reference: the live `/ops` page, and `audit/ops-tools-open-1440.png` after the rebuild.
   - Fix: the sheet is a dialog with a close button, a backdrop click, Esc, `aria-modal`, a focus trap, and focus returned to the Network button. Closed, it is not in the page. The body is Stellar Testnet, the ledger number with a relative time, API and signer dots, and contract links. Card tools sit under Operator tools.

2. **Sidebar stopped above the fold.** On wide screens the sidebar background ended with the menu, and the Testnet badge sat in the middle of the column.
   - Reference: `audit/commuter-1440.png`, `audit/ops-1440.png`.
   - Fix: the column stretches with the page and uses the surface colour. The menu and the badge stay in a sticky pane that is the viewport height, with the badge at the bottom of that pane.

3. **Ride columns did not finish together.** Top up ran longer than the card, and the cap and transfer notes left a gap beside it.
   - Reference: `audit/commuter-1440.png`.
   - Fix: the card and top up share the first row. The cap, the transfer note, and trips span the full width underneath.

4. **A fresh card sounded like an error.** The banner said a card had no room for a bus and a discounted train.
   - Fix: it now reads “Using card 1020 today” with a Change link that opens the card field. The picker also requires a balance that covers a bus and a discounted train, so the opened card can pay.

5. **Discount pills collided with trip titles.** On the operations feed the Discount chip sat in the title line and clipped “Train tap”.
   - Fix: the chip is on the line under the title, with the time.

6. **Six locked admin cards looked unfinished.** Each one repeated “Available with the operator wallet”.
   - Fix: one Admin settings panel lists the fares, the cap, the transfer window, the taxi tariff, the split in basis points, and the validator, each marked read only.

7. **Signing controls sat in the main flow.** Hosted signer and Connect wallet were on Validate and Drive. Snapshot said “Cards to cache” and showed a raw list as the label.
   - Fix: those controls are inside a closed Advanced disclosure. Offline copy is “Save balances for cards you expect to see, while you have signal.”

8. **Validate’s right column was much longer than the left.**
   - Reference: the earlier full-page Validate shot.
   - Fix: the outbox is under the tap form. Snapshot and scan share one Offline card.

9. **The landing taxi tile showed a payout, not a fare.** It said 97.5% to the driver. That split is still under review.
   - Reference: `audit/landing-390.png` for the page; the fare row is below the hero.
   - Fix: the tile is “Taxi / GHS 10.00 / then 3.00/km + 0.50/min”. The landing page no longer prints 97.5%.

10. **Cash out looked like a live MoMo payout.** Operator and driver pages offered the button on the public site.
    - Reference: `audit/driver-sample-1440.png`.
    - Fix: the public page shows a calm note that a MoMo payout on Stellar Testnet is simulated and stays off the page. The signer route now requires the admin token.

11. **Pending settlement showed GHS 0.00 while the day was still loading.**
    - Reference: `audit/ops-1440.png`.
    - Fix: those amounts use the same skeleton as the other figures until the ledger answers.

12. **The taxi meter added waiting time every second,** including while moving and when location was off.
    - Fix: waiting time comes only from the speed check in the GPS meter. If location is unavailable, waiting stays at zero.

13. **A phone bottom nav covered the start of the transfer note.**
    - Reference: `audit/commuter-390.png`.
    - Fix: on a narrow screen the transfer note and the trip list follow the top-up form, so the first screen ends on the cap and the card code.

## Checks that held

- No horizontal overflow at 1440, 1280, 1024, 768, 390, or 360 on the landing page, card, validator, driver, operations, or the unknown-address page.
- Focus rings use the gold outline on `:focus-visible`. Dialogs trap Tab and close on Esc.
- Amounts that are money use the GHS prefix. The sample taxi is GHS 21.60 for 3.20 km and 4 min.
- A card with a balance opened at GHS 19.40 after the balance check.
- The only console error in this environment was a local payment API returning 500 because that process is not running. The card still read the ledger.
