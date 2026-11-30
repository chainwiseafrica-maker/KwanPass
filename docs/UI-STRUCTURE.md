# KwanPass UI structure

Proposal for the owner to approve before anyone builds it. It answers the three structural complaints: the landing page repeats its own nav, `/ops` is every job at once, and chain identifiers sit where riders and drivers do not need them.

The audit evidence is `docs/UI-AUDIT.md`. This file is the target structure.

People:

- **Rider.** Has a card, adds money, rides.
- **Validator.** A phone at the bus or the train. Charges a tap.
- **Driver.** Runs a meter, charges the card, cashes out.
- **Operator.** Watches the day, settles, blocks a lost card. An admin, rarer, changes fares.

Today one tab bar (`apps/web/src/nav.tsx`) shows Ride, Validate, Drive, and Operate to all of them. Wallet and Get your card are not in it.

## Sitemap

```mermaid
flowchart TD
  subgraph publicSite [Public site]
    home["/  Fare and the card"]
    start["/start  Get your card"]
  end
  subgraph riderApp [Rider]
    card["/card  Balance and top-up"]
    trips["/card/trips  History"]
    wallet["/wallet  Passkey, freeze, recovery"]
  end
  subgraph staff [Staff, not in the rider bar]
    gate["/staff  Which job?"]
    val["/validator  Tap"]
    drive["/driver  Meter"]
    today["/ops  Today"]
    settle["/ops/settlement"]
    cards["/ops/cards  Block and refund"]
    system["/ops/system  Fares, splits, network"]
  end
  home --> start
  home --> card
  start --> card
  card --> trips
  card --> wallet
  gate --> val
  gate --> drive
  gate --> today
  today --> settle
  today --> cards
  today --> system
```

`/commuter` redirects to `/card` when this is built. Old paths keep working. Staff routes are linked from `/staff`, not from the rider tab bar, and not from four equal cards on the marketing page.

## Navbar

**Public header, one row.** KwanPass. Fares (in-page, the only anchor). Get your card. Nothing else. No FAQ, no Security, no How it works, no "Open the demo card".

**Public footer.** Fares. Get your card. A quiet "Stellar Testnet" pill. A text link "Staff" to `/staff`. No second copy of the header anchors.

**Rider bar, phone.** Card. Trips. Wallet. Three items. The logo goes home to the card, not back to the brochure, once the person has a card.

**Staff.** No shared four-way bar. `/staff` asks which job, once. After that the validator phone shows no other roles. The driver shows Meter and Payout. The operator shows Today, Settlement, Cards, System.

## Page by page

### `/` Public home

Purpose: tell a rider the fare and start a card.

Now: hero with a fake 42.50 card, fare rows, a Fares section, How it works, a cap essay, a security essay, eight FAQ rows, and a four-role picker. The header points at four of those sections. Detail in the audit.

Should contain:

- Keep one headline, one sentence, one button: Get your card.
- Keep one fare table. Figures come from the chain config the app already reads (`readCfg` / tariff), with the published defaults as the fallback if the read fails. Columns: Bus, Train, Train after a bus, Daily cap, Taxi. No "Cap left today" on a sample card. That number is a rider's day, and this person does not have one yet.
- Keep a picture of the card with no balance, or with the word "Your balance" and no digits. Cut "Example balance", "42.50", "Sample card".
- Move How it works into three short lines under the fare table. Cut the duplicate section and its nav item.
- Move security into one sentence under the fare table: the phone does not set the price, and a receipt opens on Stellar Expert. Cut the four security cards and the FAQ that repeats them.
- Cut the FAQ from this page. If a question must survive, it is a `/faq` page the footer links, not a header item and not the first screen.
- Cut the role grid. Staff is a footer link.

### `/start` Get your card

Purpose: passkey, then a card, then a first top-up.

Now: a yellow testnet box with a test PAN is the first thing on the phone (`local-390-start-viewport.webp`), then the three steps, and the tab bar cuts the step copy.

Should contain:

- Keep the three steps: passkey, card, top-up. This flow is already the real product (`Onboarding.tsx`).
- Keep "No real money moves" as one line next to a small Testnet pill. Move the MoMo number and the test card into that step's pay action, behind "Test payment details", not in the banner.
- Cut the product tab bar on this route. The person is not a validator yet.
- Keep the done receipt: card number, balance, short hash, Expert link.

### `/card` (today `/commuter`) Rider home

Purpose: the balance, the cap, and a way to add money.

Now: a "new here" banner, a card that says "No card yet", a false "Waking the network" notice, Top up, Show card code, a cap skeleton, a transfer essay, "Use another card", and a trips skeleton that never becomes empty. The four-role bar sits underneath.

Should contain:

- Keep the card, the balance, the cap meter, Top up, and the card code.
- Keep the empty state: "No card yet" plus one button, Get your card. Cut the wake notice unless a card id exists and the read is actually in flight.
- Keep trips as a summary of the last ride and a link to `/card/trips`. Cut the transfer essay from this page. The cap meter and the receipt already say whether the discount applied.
- Move "Use another card" to wallet settings. It is an operator habit on a rider screen.
- Cut Ride / Validate / Drive / Operate.

### `/card/trips`

Purpose: receipts.

Now: the trip list lives under the top-up form on `/commuter`.

Should contain the filters, the empty sentence, and a receipt with amount, time, discount, and a short hash plus Expert. Keep that. Cut chain wording ("fare contract") from the empty sentence.

### `/wallet`

Purpose: the passkey, freeze, and the recovery address.

Now: a second passkey creator, a card field, a scanner, and another top-up. It is not in the tab bar. The Network sheet's "Try it" is the other way in.

Should contain:

- Keep create or restore passkey, the recovery address, freeze, and move-to-wallet.
- Move top-up back to `/card`. One place to add money.
- Cut the dev `?preview=` balances and the seeded addresses.

### `/staff`

Purpose: send a worker to one job.

Now: the landing role grid and the tab bar do this for everyone, including riders.

Should contain four labelled choices: Validate, Drive, Operate, and (for the person who holds the admin key) System. One sentence each. No sample data.

### `/validator`

Purpose: charge a bus or a train tap, in one glance, in sunlight.

Now: enrolment essay, device key, Copy key, Charge (clipped by the tab bar), card field below the fold, Testnet demo mode, Offline, trip distance, outbox, offline cards, NFC panel, Advanced.

Should contain:

- Keep mode (Bus / Train), the fare from the chain, the card field, Charge, the result sheet, and the offline outbox.
- Keep enrolment as a single line and one button when this phone is not registered. Move the device key under that line, not above Charge.
- Move NFC and "save offline cards" behind the outbox, as secondary.
- Cut "Testnet demo mode". Presenting the card this phone already issued can be the normal NFC/QR path.
- Cut the other roles from the screen. A validator phone does not operate the network.

### `/driver`

Purpose: run the meter and get paid.

Now: the meter, a demo checkbox, a card field, Charge, a "3.2 km · 4 min wait" button, then sign-in, earnings, and settlement. The sign-in is below the thing it unlocks.

Should contain:

- Keep the meter, Start / Stop, the card, Charge, the receipt (fare, what the driver receives, short hash).
- Keep earnings and withdraw on a second view, Payout, linked from this screen. Not stacked under the meter.
- Cut "Testnet demo mode" and the preset trip button from the main column. Typing metres remains under Meter controls.
- Move the wallet directory off this screen. The driver signs in with the passkey. A Stellar wallet is an advanced line on Payout, because that is who pays the fee in XLM.

### `/ops` Today

Purpose: what happened today.

Now: eight tiles, a chart, a 40-row feed with hashes, pending balances, a cash-out paragraph, sign-in, a settlement split, a settings table, and six admin folds. See the audit inventory.

Should contain:

- Keep four numbers: revenue, bus taps, train taps, taxi trips.
- Keep the feed: mode, card, amount, time. The hash stays as a short Expert link on the row.
- Keep a one-line link to Settlement if money is still pending.
- Cut the chart from the first screen. It moves to Settlement.
- Cut sign-in from the middle of the numbers. If the person is not an operator, `/staff` already sent them through sign-in.
- Cut admin folds, the settings table, the split cards, and the cash-out essay from this page.

### `/ops/settlement`

Purpose: who is owed what.

Should contain the pending table (operator, driver, union, platform), the 7-day chart, and withdraw. Figures are the chain's. If the day has no fares, the empty sentence is "No fares yet today." Cut "Bus fare · worked example" and the canned hash (`SettlementSplit.tsx:116-117`).

### `/ops/cards`

Purpose: stop a lost card and refund it.

Should contain one card field, status, Block, Refund (only when blocked), Unblock, and validator on/off. This is today's fraud desk (`OpsDesk.tsx`) and it replaces the second Card block fold in `OpsAdmin.tsx`. Cut the shell command that prints the contract id. An invite code can stay. The runbook command cannot.

### `/ops/system`

Purpose: the rare admin and the network details a rider should never see.

Should contain the live fare, cap, taxi tariff, and split, each with Edit behind a confirm step. Validator and operator accounts show shortened, and expand on Edit. The Network sheet moves here: ledger time, relay health, and the four contract links. Cut it from the rider header. Wasm hashes stay out of the UI.

## Operator, simplified

```mermaid
flowchart LR
  today[Today]
  settle[Settlement]
  cards[Cards]
  system[System]
  today --> settle
  today --> cards
  today --> system
```

Today is the only page a judge should need. Settlement is the money. Cards is the exception. System is advanced and closed by default: fare edits, splits, new validators, contract links, relay health. A person who only blocks lost cards never sees a `G…` address or a basis-point form.

## Testnet, without looking like a demo

One pill, "Testnet", on the public footer and on the staff System page. The rider card does not wear a warning banner. The pay step can say "Test payment" and reveal the test MoMo number there. No sample balance, no sample card, no demo mode, no worked example.
