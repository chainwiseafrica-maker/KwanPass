# KwanPass UI revamp plan

The owner approved every slice. The build is on `feat/ui-revamp`. Shots and the crawl are in `docs/ui-revamp/`. The audit is `docs/UI-AUDIT.md`. The target map is `docs/UI-STRUCTURE.md`. This file is the order of work.

No product code in this change. When a slice is approved, it is one branch, one vertical slice, and `pnpm check` plus the checks named on that slice.

## Look

Keep Daylight Kente. Limestone canvas, white panels, forest ink, one kente weave. The weave stays on the card edge and the cap meter. It does not become a background pattern.

The thing a person remembers is the card: forest, gold chip, one balance, the day's cap filling in strips. Marketing looks like a transit operator. One fare table. One button. Staff screens look like tools: big type for the fare, almost no chrome.

Motion is one moment per job. The balance counts when a top-up lands. The validator result fills the screen. Nothing else animates on the way in. Panels that pop in after a network read reserve their height first, so the validator stops shifting (CLS 0.161 today). `prefers-reduced-motion` already kills animation. Keep that.

Do not add a second typeface, glass cards, or a dark theme.

Tokens stay the ones in `apps/web/src/styles.css`. The slice that touches CSS deletes the duplicate aliases (`--green`, `--gold`, `--red`), replaces the one-off hex listed in the audit with tokens, and stops using `.steps` for both the brochure and onboarding.

## Demo-isms, as a product

| Today | Instead |
|---|---|
| Example balance 42.50, Sample card, hero fare rows | A card with no digits, and one fare table read from the chain |
| "Open the demo card" | Get your card. It goes to `/start`. There is no second button. |
| Four roles "to work" on the home page | A footer link, Staff |
| Yellow box with a test PAN on step 1 | A Testnet pill. The test number sits on the pay step, under "Test payment details". |
| Network sheet "Try it" on the rider page | System page for the operator. The rider never sees contract links. |
| Testnet demo mode, "3.2 km · 4 min wait" | The real meter and the real card code |
| Worked-example settlement | "No fares yet today" |
| `?preview=` fake wallet and KGHS 4.25 | Deleted. Screenshots use the empty and error states the product already has. |
| "Use another card" on the rider home | Wallet settings, for the person who holds more than one card |

## Slices

Each slice is shippable on its own. Later slices assume the earlier nav exists. `done_when` is a Playwright shot at 390 and 1440, a console with no errors, and axe with no serious or critical nodes on the routes that slice touched.

### 1. Separate the roles

Build the nav in `docs/UI-STRUCTURE.md`: public header, rider bar (Card, Trips, Wallet), `/staff` gate, no four-way bar on rider pages.

Acceptance: a new visitor on `/commuter` does not see Validate, Drive, or Operate. `/staff` is the only door to those jobs. Keyboard order on a rider page starts at the card, after Skip.

Done when: `docs/ui-audit/` style shots of `/`, `/commuter`, `/staff` at 390 and 1440. Console clean. Axe clean on those routes.

### 2. One home page

Replace the landing with the fare table and Get your card. Delete the sample balance, the second CTA, the FAQ block, the security grid, the role grid, and the duplicate how-it-works section. Fix `.steps` so onboarding and any remaining list do not share a class.

Acceptance: the first screen at 390 shows the headline, the fare table, and one button, with no "42.50", "Sample", "Example", or "demo". At 1440 the fare table is a row, not a stacked essay. Header has Fares and Get your card only.

Done when: shots of `/` at 390, 768, and 1440. Search of the rendered text finds none of those four words. Console clean. Axe clean.

### 3. A real empty card

On `/card`, no wake notice without a card id. Trips show the empty sentence immediately when there is no card. "Use another card" leaves this page. Top-up stays. `/start` loses the test PAN from the first box and loses the role tab bar.

Acceptance: a fresh session shows "No card yet", the empty trips sentence, and no "Waking the network". Get your card is the only next step. `/start` at 390 shows the passkey step above the fold, not a test card number.

Done when: shots of `/commuter` and `/start` at 390. The false wake string is absent. Console clean. Axe clean, including the trips loader (give the loading node a role, or do not give a plain `div` a label).

### 4. Operator is four pages

Split `/ops` into Today, Settlement, Cards, and System as in `docs/UI-STRUCTURE.md`. Today is the metrics and the feed. Settlement gets the chart, the pending table, and withdraw. Cards gets the fraud desk only. System gets fare edits, splits, and the contract links.

Acceptance: the first viewport of `/ops` at 390 contains no `<details>` admin form, no shell command, and no contract id. A empty feed says "No fares yet today" and does not link a canned hash.

Done when: shots of `/ops` and `/ops/system` at 390 and 1440. Console clean. Axe clean.

### 5. Validator and driver, one job each

Charge sits fully above the tab bar at 390×844, with the card field on the same screen. Enrolment is one line. CLS on `/validator` stays under 0.1 because the enrolment slot has a reserved height. Driver sign-in is the gate, then the meter. Demo mode and the preset trip leave the main column. Payout is the second driver view.

Acceptance: the Charge button's box does not intersect the tab bar at 390. The rendered validator page does not contain "demo". The driver page does not contain "3.2 km" above the fold.

Done when: viewport shots (not full-page stitches) of `/validator` and `/driver` at 390. A PerformanceObserver on `/validator` reports CLS under 0.1. Console clean. Axe clean.

### 6. Receipts only, where money moved

Keep `TxLink`. Remove contract links, ledger sequence, and full addresses from rider and driver screens. Device key stays on the enrolment line. The wallet page may show the shortened wallet id. System holds the four contract links.

Acceptance: rider and driver HTML contains no `CAIAD` / `CCH3` / `CBHJ` / `CBPE` contract ids and no `FARE_ENGINE=` command. A successful receipt still has an Expert link.

Done when: the slice-3 and slice-5 shots plus a receipt fixture. Axe clean.

## Cut, if the demo has to be flawless before the rest

Drop in this order. Do not drop the passkey, the card, the tap, or the receipt.

1. The landing FAQ, security grid, cap essay, and role picker.
2. The sample card and "Open the demo card".
3. Testnet demo mode and the 3.2 km button.
4. The worked-example settlement.
5. Admin fare and split edits on the Today page. Leave them on System, or hide System until after the pitch.
6. The Stellar wallet directory on the rider and driver paths. Passkey only.
7. "Use another card" on the rider home.
8. The Network sheet on rider pages.

## What not to do

Do not restyle the app onto a new palette. Do not add motion on scroll. Do not put a wasm hash, a contract id, or a test PAN on the rider card. Do not keep a shared tab bar "so judges can jump around": `/staff` is that door, and it is one screen, not a permanent bar.
