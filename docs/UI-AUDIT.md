# KwanPass UI audit

Audit only. No product code was changed. Captured 29 Nov 2026.

- Local: `pnpm --filter @kwanpass/web dev` on `main` at `91d6fd1`, `http://127.0.0.1:5173`.
- Live: `https://kwanpass-web-stellar-qns7.onrender.com` (the qns7 web deploy). The two origins painted the same screens. They disagree on the Network sheet: live says the fee relay is up, local says unreachable (CORS).
- Viewports: 390×844, 768×1024, 1440×900. Routes: `/`, `/start`, `/wallet`, `/commuter`, `/validator`, `/driver`, `/ops`, `/no-such-page`, and the Network sheet opened from `/commuter`.
- Tool: `apps/web/scripts/ui-audit.mjs` (Playwright, system Chrome). Numbers are in `docs/ui-audit/report.json`. Screenshots are WebP in `docs/ui-audit/`.
- Live console, with no injected script: clean on `/`, `/wallet`, and `/ops`. The CSP errors in `report.json` for the live origin are the audit injecting axe (`script-src 'self'` blocks it). Axe counts below are from the local server. Live axe did not run.

The product already has a real daylight palette, a card, and plain sentences. It does not yet behave like one product. The first screen is a brochure that repeats itself, every role shares one tab bar, and `/ops` is the whole back office on a single scroll.

## Demo-isms

KwanPass is a product that happens to run on Testnet. The UI still introduces itself as a sample.

| What a person sees | Route | Source | Shot |
|---|---|---|---|
| Eyebrow "Example balance", figure **42.50 GHS**, line "Sample card" | `/` | `apps/web/src/pages/Landing.tsx:79-81` | `docs/ui-audit/local-390-home.webp`, `local-1440-home.webp` |
| Button "Open the demo card" (same destination as "Open your card": `/commuter`) | `/` | `Landing.tsx:64` | same |
| Hero rows that are not the rider's day: Aayalolo bus GHS 5.00, Train after a bus GHS 4.00, Cap left today GHS 11.00 | `/` | `Landing.tsx:85-88` | same |
| Fare tiles hardcoded beside the hero (5.00 / 8.00 / 20.00 / "GHS 10.00") | `/` | `Landing.tsx:4-8` | same |
| "The same network, four places to work" plus Ride / Validate / Drive / Operate | `/` and 404 | `Landing.tsx:178-196`, `NotFound.tsx:13-17` | `local-1440-home.webp` |
| Header and every product page: "Running on Stellar Testnet" pill. On `/start` a yellow box leads with "STELLAR TESTNET", "No real money moves", MoMo `055 123 4987`, card `4084 0840 8408 4081`, CVV 408 | `/start` | `Onboarding.tsx:198-205`, `styles.css:1759` (`text-transform: uppercase`) | `local-390-start.webp` |
| Network sheet: "Try it (Testnet, real flow)", the same test PAN, "Try it: create a wallet" | every product route | `DemoControl.tsx:106-113` | `local-390-network.webp`, `live-390-network.webp` |
| Checkbox "Testnet demo mode" and "Present the card on this browser". Error copy: "Demo mode does not charge the public card." | `/validator`, `/driver` | `Validator.tsx:570-580`, `Driver.tsx:275-283` | `local-390-driver.webp` |
| Button "3.2 km · 4 min wait" as a peer of Charge | `/driver` | `Driver.tsx:146-150`, `Driver.tsx:296-298` | `local-390-driver.webp` |
| "Open the demo card" lands on "No card yet". There is no shared demo card. | `/` → `/commuter` | `Landing.tsx:64`, `Commuter.tsx:275` | `local-390-commuter-viewport.webp` |
| Empty settlement feed is replaced by "Bus fare · worked example" and a fixed hash | `/ops` when the feed is empty | `SettlementSplit.tsx:6-7`, `SettlementSplit.tsx:116-117` | not on screen this run: today's feed had real taps. The fallback is still in the render path. |
| Ops block form starts on card `1001`, the "public card" demo mode refuses | `/ops` | `OpsAdmin.tsx:61`, `Validator.tsx:240` | inside the Card block fold |
| `?preview=recovery` paints a signed-in wallet, card 9001, balance **KGHS 4.25** (`42_500_000` stroops, not 42.50) | `/wallet` local only | `Wallet.tsx:39-62` | `local-390-state-preview-wallet.webp` |
| `?preview=refund` forces the fraud desk with a hardcoded contract id | `/ops` local only | `Ops.tsx:135`, `Ops.tsx:311` | dev only, not in the default crawl |
| localStorage key `kwanpass-demo-card` is how the open tabs share a card | rider, driver, validator | `demo-card.ts:1-2` | not labelled on screen |

Copy that is honest and should stay, but not as the headline: "Running on Stellar Testnet", "No real money moves", and a short note that Paystack is in test mode. The test PAN does not belong in the first box a rider reads, and it does not belong in a sheet labelled Network on the ride screen.

Validator bus/train buttons also print `GHS 5.00` and `GHS 8.00` in the component (`Validator.tsx:548-552`) instead of the fares `readCfg` already loads for the cap. The landing repeats those numbers a third time. If the chain fare changes, the marketing page and the mode buttons stay on the old figure.

## Landing versus the navbar

Header nav (`Landing.tsx:46-51`): How it works (`#how`), Fares (`#fares`), Security (`#security`), FAQ (`#faq`), then a button "Open your card".

Footer (`Landing.tsx:205-213`) repeats those four anchors and adds Card, Validator, Driver, Operations.

| Section, in page order | In the header? | What else already said it |
|---|---|---|
| Hero headline, lede, three chips | No | The lede is the how-it-works story. The chips are the fare rules. |
| Example card and three fare rows | No | The Fares section and the FAQ say the same prices. |
| Fares (`#fares`) | Yes | Hero rows, chips, FAQ "How does the daily cap work?", "When is the train half fare?", "Does a taxi use the cap?" |
| How it works (`#how`) | Yes | Hero lede. FAQ "What is KwanPass?" |
| Daily cap and Transfer (`#cap-story`) | No | Fares, How it works step 02, and two FAQ answers. |
| Trust and security (`#security`) | Yes | FAQ "Where do I check a charge?", "What if the bus has no signal?", "Is this a bank balance?" |
| Questions (`#faq`), eight items | Yes | Each answer restates a section above. |
| Get started, four roles | No | The footer, and the tab bar on every other route. |

A judge in the first 30 seconds sees a fake balance, four ways to read the same fare rule, and a role picker. They do not see their own card. `Get your card` (`/start`) is a hero button only. It is not in the nav.

At 1440 the "How it works" steps are one full-width column (`local-1440-home.webp`). The 3-column rule at `styles.css:1686` is overridden by `styles.css:1776`, which was meant for the onboarding list and selects every `.steps`. At 768 the three steps sit 2 + 1 and the middle card's sentence is cramped (`local-768-home.webp`).

## `/ops` inventory

Unsigned `/ops` on a phone is one scroll. Shot: `local-390-ops.webp`. Today the feed was real: revenue GHS 24.60, 2 bus, 1 train, 1 taxi, hashes such as `5a987bd4…6cc937` with "on Stellar Expert".

| Block | Who it is for | How often | On the first screen today |
|---|---|---|---|
| Eight metric tiles | Operator on duty | Many times a day | Yes |
| Last 7 days chart | Operator, weekly | Once a day | Yes, under the tiles |
| Event feed, up to 40 rows, each with a hash link | Operator | Many times a day | Yes |
| Pending settlement (operator, driver, union, platform) | Finance | A few times a day | Yes |
| Operator cash-out paragraph | Operator | Rare | Yes |
| Passkey and "Use a Stellar wallet instead" | Operator | Once a session | Yes |
| Fraud desk (block, refund, validator on/off, invite code, shell command) | Fraud / supervisor | Rare | Only after a passkey. Hidden this crawl. |
| Settlement split cards | Finance | A few times a day | Yes. Repeats the feed. |
| Admin settings table (read-only fares, taxi rates, split bps, truncated validator operator) | Admin | Rare | Yes |
| Folds: Fares and cap, Taxi tariff, Validator, Split, Card block (default card 1001), Operator withdraw | Admin | Rare | Summaries visible. Forms duplicate the table above. |

Card block exists twice: `OpsDesk.tsx` for a passkey and `OpsAdmin.tsx:262-268` for a wallet. Fare numbers exist twice: the read-only table (`Ops.tsx:90-100`) and the edit folds (`OpsAdmin.tsx:217-275`). Settlement exists three times: the metric tiles, the pending table, and `SettlementBoard`.

Nothing on this page tells a person which job they opened. The tab is labelled Operate. The title is Today. The lede is "Taps, fares, and what has settled on the network." Then the page keeps going into admin writes.

## Raw hashes, ids, and addresses

Wasm hashes are not painted. `accountWasmHash` lives in `apps/web/public/kwanpass.staging.json` and is not referenced from a component.

| Where | What is on screen | Proposal |
|---|---|---|
| Trip receipt, top-up receipt, validator result, driver payout, withdraw sheet | Short hash and "on Stellar Expert" (`Shell.tsx:35-40`) | Keep |
| `/ops` feed and settlement cards | Same `TxLink`, one per row | Keep on the row. Do not also print the hash in a second split card for the same fare. |
| Onboarding, after each step | "Wallet created" / "Card linked" plus `TxLink` | Keep on the done receipt. Do not make the hash the step. |
| Network sheet | "Fare engine", "Taxi tariff", "Settlement", "KGHS asset". The id is the link target, not the label (`DemoControl.tsx:96-102`). Ledger sequence is shown. | Move to an operator System page. A rider does not open this from the card. |
| Sign-in panel | `G…` / `C…` four-and-four, linked to Expert (`SignInPanel.tsx:40-42`) | Move. "Signed in" is enough on the meter and the desk. |
| `/wallet` | `Wallet C…` in a `<code>` (`Wallet.tsx:160-161`) | Keep on the wallet page only. |
| Validator registration | "Device key" truncated, button copies the full address (`Validator.tsx:521-538`) | Move under enrolment. It currently sits above Charge. |
| NFC panel | Truncated device address (`NfcTapPanel.tsx:142`) | Same. |
| Fraud desk, no role yet | A shell line with the fare-engine id and the wallet address (`OpsDesk.tsx:81`, `OpsDesk.tsx:112`) | Cut from the product. It is an operator runbook. |
| Admin folds | Full validator and operator addresses in inputs (`OpsAdmin.tsx:237-252`) | Move to System. Show a short form until Edit. |
| Admin settings row | Operator address, four-and-four (`Ops.tsx:100`) | Move with the row to System. |
| Dev preview | Full `C…` and `G…` constants (`Wallet.tsx:58-61`, `Ops.tsx:311`) | Cut. |
| Card number | The rider's card id | Keep. It is the product, not a chain address. |

## Glitches

P0 breaks a phone demo. P1 looks broken or tells a lie. P2 is polish.

| Sev | What | Where | Shot | Cause |
|---|---|---|---|---|
| P0 | "Charge tap" is sliced by the bottom tab bar. The card field, which Charge needs, is below that. | `/validator` 390×844 | `local-390-validator-viewport.webp` | Sticky `.action-bar` (`styles.css:1263-1270`) sits on `.sidenav` (`styles.css:160-174`). Registration (`Validator.tsx:511`) pushes Charge down into the bar. |
| P1 | "Waking the network…" with no card on the account. The balance is not loading. There is no card. | `/commuter` | `local-390-commuter-viewport.webp` | `useWake(balance === null && !balanceError)` (`Commuter.tsx:69`, `Commuter.tsx:308`) stays true because the read effect returns when `card === null` (`Commuter.tsx:90`). |
| P1 | Trips never reach the empty state without a card. The skeleton stays. The audit waited 15s for "No trips in the last 7 days" and timed out. | `/commuter` | `local-390-commuter.webp` | `historyReady` is set only inside that same effect (`Commuter.tsx:101`). `TripHistory.tsx:66-71` treats that as loading. With a card and a dead RPC, the empty state does appear (`local-390-state-error-commuter.webp`). |
| P1 | "Open the demo card" opens "No card yet". | `/` → `/commuter` | both shots above | `Landing.tsx:64` |
| P1 | How it works is a single column on a 1440 screen. | `/` | `local-1440-home.webp` | `styles.css:1776` overrides `styles.css:1686` for every `.steps`. |
| P1 | Passkey create shows "127.0.0.1 is an invalid domain". | `/start` local | `local-390-state-rejected-passkey.webp` | `Onboarding.tsx:75` surfaces the thrown message. No rejected-signature sentence. |
| P1 | "Use a Stellar wallet instead" opens a directory (Albedo, xBull, GHOSTSIG, Varial, Fordefi) with small Install marks. No "Freighter is not installed". No wrong-network screen. The kit is pinned to Testnet in `wallet.ts:18`. | `/driver` | `local-390-state-wallet-not-installed.webp` | `signin.ts:93`, `wallet.ts:27-30` |
| P1 | Validator first screen is the enrolment wall, then a clipped Charge. CLS **0.161** at 390 when that panel arrives (poor). | `/validator` | viewport shot; `report.json` shifts on `.segment` | `Validator.tsx:511-543` inserts above the control. |
| P1 | `/start` first screen ends under the tab bar. The test-card box is the largest thing on it. | `/start` 390 | `local-390-start-viewport.webp` | `Onboarding.tsx:200-205` plus the fixed tab bar. |
| P1 | Local Network sheet: "Fee relay unreachable." Live sheet: "Fee relay up." | Network sheet | `local-390-network.webp`, `live-390-network.webp` | `DemoControl.tsx:34` calls the public gateway origin. Chrome logged CORS for `http://127.0.0.1:5173`. |
| P2 | Nav links under the 48px target. "Fares" measured 38×44, "FAQ" 29×44. Breadcrumb "Home" 40×21. Expert links on `/ops` about 21px tall. Contract links in the sheet about 17px tall. | `/`, `/ops`, Network | report `smallTargets` | `styles.css` vs `--tap: 48px` |
| P2 | `.role::after` sets `font-size` twice; the `!important` one wins. | landing role cards | `styles.css:371-378` | |
| P2 | Uppercase "STELLAR TESTNET" fights the design note that labels are never uppercase. | `/start` | `styles.css:1759-1768` | |

The tab bar looks mid-page in full-page screenshots because it is `position: fixed`. Viewport shots (`*-viewport.webp`) are the ones that show the real overlap. On `/commuter` at 390 the bar sits cleanly under the cap card. The broken cases are `/validator` and the bottom edge of `/start`.

## Vitals

Lab, one headless Chrome load, animations left on. Not field data. LCP and CLS from a `PerformanceObserver` installed before navigation. INP is the longest event-timing entry after one click (FAQ summary on `/`, first button on `/wallet`).

| Page | Origin | LCP | CLS | INP |
|---|---|---|---|---|
| `/` 390 | live | 808 ms | 0 | 16 ms |
| `/` 390 | local | 584 ms | 0 | 16 ms |
| `/wallet` 390 | live | 508 ms | 0 | 24 ms |
| `/wallet` 390 | local | 360 ms | 0 | 24 ms |
| `/commuter` 390 | both | local 392 / live 508 | 0.033 | not clicked |
| `/ops` 390 | both | local 628 / live 792 | 0.020 | not clicked |
| `/validator` 390 | both | local 824 / live 1216 | **0.161** | not clicked |
| `/validator` 768 | both | ~400 ms | 0.078 | |
| `/validator` 1440 | both | 396 ms | 0.045 | |

Home and wallet are inside a good band. The validator shift is the one that fails the "no layout shift" bar. `/commuter` also shifts 0.033 when the cap panel and the top-up jump button arrive (`report.json` sources `panel cap`, `jump-topup`).

## Axe

Local, axe-core 4.10.3, 390 and 1440. Counts are nodes.

| Route | Critical | Serious | Moderate | Minor |
|---|---|---|---|---|
| `/`, `/start`, `/wallet`, `/validator`, `/driver`, `/ops`, 404 | 0 | 0 | 0 | 0 |
| `/commuter` (each width) | 0 | 1 `aria-prohibited-attr` | 1 `landmark-unique` | 0 |
| Network sheet (each width) | 0 | 1 same | 1 same | 1 `aria-allowed-role` |

- Serious: `div[aria-label="Loading trips"]` (`TripHistory.tsx:67`). A label on a `div` with no role.
- Moderate: `<aside class="sidenav">` plus the other `<aside>`s on the card page (start callout, transfer). Several `complementary` landmarks.
- Minor: the Network sheet is an `<aside role="dialog">` (`DemoControl.tsx:84`).

Keyboard on `/` at 390: Tab order is Skip to content, brand, How it works, Fares, Security, FAQ, Open your card, Get your card. Each focus ring is `solid 3px rgb(10, 107, 71)` with offset 3px (`styles.css:114-116`). Skip works. The product tab bar is before `#content` in the DOM (`App.tsx:39-48`), so without Skip the role links come before the task.

Contrast: axe reported no `color-contrast` nodes on the pages it scanned. Focus and body text use the forest and ink tokens. This pass did not recompute every pair in `tokens.ts`; `ui.test.tsx` already asserts those.

## States

| State | Result | Evidence |
|---|---|---|
| Empty, no card | Broken. "No card yet" is real. Trips stay on a skeleton. A wake notice claims the network is slow. | `local-390-commuter-viewport.webp`. Wait for the empty-trips sentence timed out. |
| Empty, card set, no trips | Present, once a card id exists. | `local-390-state-error-commuter.webp` ("No trips in the last 7 days"). |
| Loading | Present. Skeleton on the balance, wake copy after about a second. | `local-390-state-loading-commuter.webp` (RPC delayed, card 1001). |
| Error | Present. Balance "Unavailable" and a banner. The sentence is calm. | `local-390-state-error-commuter.webp` |
| Offline | Present. Pill "Offline", Charge label becomes the queue path, outbox shows "0 pending". | `local-390-state-offline-validator.webp` |
| Pending row | The outbox chrome is present. This click did not enqueue a row (still "0 pending"). | `local-390-state-pending-validator.webp` |
| Success, hash + Expert | Present on `/ops` for real taps. Not present on a new card, which is correct, except the empty state never arrives (above). | `local-390-ops.webp` |
| Rejected signature | Broken copy. The failure banner is "127.0.0.1 is an invalid domain", not a cancelled-passkey sentence. | `local-390-state-rejected-passkey.webp` |
| Wallet not installed | Partial. The kit lists wallets and marks some Install. There is no screen that says the wallet app is missing. | `local-390-state-wallet-not-installed.webp` |
| Wrong network | Missing. No screen. `wallet.ts` pins Testnet and does not say so in the modal. | code, and the modal shot |

## Design system

"Daylight Kente" is real and mostly one system. Source of truth: `apps/web/src/styles.css:1-91` and `apps/web/src/tokens.ts`. `docs/DESIGN.md` matches those tokens. The drift is local overrides and one shared class name.

Type: Archivo, `--text-xs` through `--text-4xl` (13 / 14 / 16 / 18 / 24 / 30 / 36 / 52px). Display headings use `font-stretch` and weight 800. Weights 650, 750, and 850 appear as magic numbers (`styles.css:208`, `styles.css:244`, `styles.css:1766`).

Space: 4px steps `--space-1` … `--space-12`. Many raw gaps remain (`4px`, `6px`, `10px`, `12px` on `.tabbar`, `.brand`, `.crumbs`).

Radius: 8 / 10 / 14 / 22, plus raw `12px` on `.mark` and `.tabbar a`, `7px` on the chip, `999px` pills.

Colour tokens are aliased three times: `--green` and `--link` equal `--forest`, `--gold` equals `--kente-ink`, `--red` equals `--kola` (`styles.css:20-26`). One-off hex that is not a token: `#ecd58a` (testnet borders, lines 204, 630, 749, 901), `#e6cf7a` (line 1744), `#0f4a33` and `#0a2e21` (card gradient, lines 393 and 836), `#ffd85a` and `#c99400` (chip, line 417), `#e6eef8` / `#1d4f8a` (train glyph, line 811, and again line 1917), `#3ddc97` (live dot, line 864), `#e2e8df` and `#e8ede6` (tracks, lines 915, 1029, 1056, 1481), `#b7e0c8` and `#f3b9bd` (banner borders, lines 632-633).

Components that are duplicated instead of shared: the brand mark (`App.tsx:17-26` and `Landing.tsx:39-45`), the role cards (`Landing.tsx` and `NotFound.tsx`), passkey create (`Onboarding.tsx`, `Wallet.tsx`, `SignInPanel.tsx`), top-up amount tiles (`Commuter.tsx` and `Onboarding.tsx` and again on `Wallet.tsx`), Expert links (`TxLink` and a second implementation in `SettlementSplit.tsx:90-93`).

## What the structure should become

The page-by-page keep / move / cut list, the navbar, and the operator split are in `docs/UI-STRUCTURE.md`. The order of work is in `docs/UI-REVAMP-PLAN.md`.

## Earlier pass, 27 November 2026

The notes below were the previous `docs/UI-AUDIT.md`. They describe fixes that landed on `feat/production-ui`. They are not this audit. Several of those fixes are visible now (the Network sheet closes, the admin list is one panel). The 29 Nov findings above are what is still wrong.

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
