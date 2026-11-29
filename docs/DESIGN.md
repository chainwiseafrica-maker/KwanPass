# KwanPass design system: "Daylight Kente"

Branch `feat/ui-redesign`. This file covers the audit of the UI as of 2026-11-28, the direction we chose, the tokens, the components, and the main flows. Status tags: **[built]** means it's on this branch. **[spec]** means it's designed here but not built yet.

Guidance we used (copies with sources are kept outside the repo in `/workspace/design-skills/`):
- Anthropic's frontend-design skill: anchor the look in the subject, avoid the common generated-design tells, plan tokens first, then critique from screenshots.
- Vercel's Web Interface Guidelines: focus, hit targets, `touch-action`, loading states, copy.
- WCAG 2.2 AA: 4.5:1 for text, 3:1 for UI parts, and target size 2.5.8.

## 1. Audit of the previous UI

Screenshots are in `/workspace/kwanpass-ui-shots/before/`.

| # | Problem | Where | Why it matters |
|---|---|---|---|
| A1 | Dark green background, one bright green accent, and gold on everything. This is one of the most common generated-design looks, and nothing about it says Ghana. | All screens | Judges see dozens of these. There's no identity to remember. |
| A2 | Dark theme everywhere, even on the validator, which runs outdoors at bus stops and stations in direct sun. Muted text was `#c5ddd2` on `#07140e` with glass blur. | Validator, Driver | Dark UIs wash out in sun glare. The validator has to be readable at a glance. |
| A3 | Money set in Fraunces, a soft literary serif with old-style figures. The balance, fares, and the cap all read like a book title. | Card, meter, ops stats | Fintech and transit references (Revolut, Wise, TfL, Octopus) use a strong sans with tabular figures, because people compare amounts. |
| A4 | Every block is the same glass card with the same radius, border, and shadow. A top-up form, a callout, and a stat tile all look alike. | All | There's no hierarchy, so the eye can't find the main action. |
| A5 | All-caps tracked eyebrows ("DAILY CAP", "BALANCE", "BUS TO TRAIN"), arrows on every link, and a text "SHOW" toggle on every fold. | All | Template chrome that adds noise without information. |
| A6 | A tap result was a small sheet, the same size for success and failure, with no sound or vibration. | Validator | A conductor needs the result in under a second without reading. Octopus and TfL readers use colour, a tone, and a light. |
| A7 | Nothing warned about a low balance. A rider found out at the reader. | Commuter | That's the most common way a transit card fails its rider. |
| A8 | "Top up" showed twice on mobile, as a full-width jump button and again as the form, and "Show card code" sat on its own row. | Commuter | Vertical waste above the fold. |
| A9 | Fonts loaded render-blocking from Google Fonts (2 families, 6 weights, 3 `<link>`s). | `index.html` | That's slower on Ghanaian 3G/4G, breaks an offline PWA, and widens the CSP. |
| A10 | Hand-drawn SVG icons with uneven stroke and size. | Nav, trip list | The icons looked inconsistent with each other. |
| A11 | On mobile the testnet pill pushed the logo off the edge ("KwanPas…"). | Mobile header | Broken first impression. |
| A12 | The commuter desktop grid left a large empty band between the card and the cap meter. | Commuter, 1440px | Layout bug. |

What already worked well, and was kept:
- 48px targets.
- Visible focus.
- Reduced-motion support.
- Skeletons and "waking the network" notices.
- Receipts that link to Stellar Expert.
- The offline outbox.
- Accessible dialogs with a focus trap.
- Copy that is plain and honest about Testnet.

## 2. Direction

**Daylight Kente.** KwanPass looks like a well-made transit object used outdoors in Accra.

The canvas is a light limestone grey-green, with white panels and deep forest-green ink, so every screen survives midday sun. Ghana shows up in one deliberate place: the **kente weave**, woven strips of gold, forest, kola red, and cream. It runs along the edge of the card, across the top of the app, and fills the daily-cap meter strip by strip as you ride. The meter is the brand's memorable thing. Everything else stays quiet.

The type is one family, Archivo, and contrast comes from its width axis. Amounts and headings use the expanded, heavy cut, like painted trotro and station signage. Body text uses the normal width. Figures are always tabular.

Why it isn't a cliché: there are no flags, no Adinkra clip-art, and no stock "African pattern" backgrounds. The weave is an abstract strip pattern built from Ghana's flag and kente colours. It only appears where it carries meaning: the card, and how much of the day's cap you've used.

Self-critique against the frontend-design checklist:
- We avoided the cream-plus-serif-plus-terracotta look.
- We moved away from near-black with one acid accent, which is what we had before.
- The card kit has radius by hierarchy, not one radius everywhere.
- We removed the uppercase eyebrows, the "→" on links, and the text "SHOW" toggles.
- Monospace is not used for data.

## 3. Tokens [built]

The source is `apps/web/src/styles.css` `:root`, mirrored in `apps/web/src/tokens.ts`. Contrast pairs are asserted in `ui.test.tsx`.

### Colour

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--bg` | `#eef1ea` | Limestone canvas | — |
| `--surface` | `#ffffff` | Panels | — |
| `--card` | `#f7f9f5` | Raised rows, empty states | — |
| `--ink` | `#0f2a1f` | Forest ink, body text | 13.4:1 on bg |
| `--muted` | `#4a5d54` | Secondary text | 6.2:1 on bg, 7.0:1 on white |
| `--line` / `--line-strong` | `#d5ddd4` / `#b9c6bb` | Hairlines, input borders | — |
| `--forest` | `#0a6b47` | Primary action, links, focus ring | White on it is 6.5:1 |
| `--forest-deep` | `#0d3b2a` | The card, the meter, selected segments | Cream on it is 11.6:1 |
| `--kente` | `#f2b705` | Kente gold: fills and signals only, never text on light | Ink on gold is 8.4:1; gold on forest-deep is 6.9:1 |
| `--kente-ink` | `#8a6400` | Gold-family text on light | 5.4:1 on white |
| `--kola` | `#b8202b` | Declines, low balance | White on it is 6.4:1 |
| `--ok-bg` / `--ok-ink` | `#e3f4ea` / `#0b4d33` | Success surfaces | 8.7:1 |
| `--bad-bg` / `--bad-ink` | `#fde8e8` / `#7a1018` | Error surfaces | 9.3:1 |
| `--warn-bg` / `--warn-ink` | `#fff4cc` / `#5c4300` | Testnet flag, low balance, badges | 8.4:1 |
| `--weave` | repeating gradient | The kente strip (card edge, top bar, cap fill, meter edge) | Decorative |

### Type

Archivo Variable is self-hosted through `@fontsource-variable/archivo/wdth.css`, which covers width 62–125 and weight 100–900. Only the Latin subset downloads, and it uses `font-display: swap`.

| Role | Setting |
|---|---|
| Display: H1, balance, fares | 800–850 weight, `font-stretch` 112–120%, −0.025 to −0.04em tracking, tabular figures |
| H2 | 800 weight, 106% width, 1.2–1.45rem |
| Body | 450–600 weight, 100% width, 16px base, 1.5 line height |
| Labels | 600–650 weight, sentence case, 14px, never uppercase |
| Inputs | 17px (validator 22px), 600 weight, tabular figures; stays ≥16px so iOS doesn't zoom |

Scale: 13 / 14 / 16 / 18 / 24 / 30 / 36 / 52px, with the display sizes fluid via `clamp()`.

### Space, radius, elevation

- **Space:** 4px base: 4, 8, 12, 16, 20, 24, 32, 40, 48.
- **Radius by hierarchy:**
  - The card and sheets: `--radius-lg` 22px.
  - Panels: `--radius` 14px.
  - Controls: `--radius-sm` 10px.
  - Chips: 999px.
- **Elevation:**
  - `--shadow-1` is a hairline lift for panels.
  - `--shadow-2` is for hover.
  - `--shadow-card` is a deep forest drop, used only on the physical-object surfaces (card, meter).
- **Targets:**
  - `--tap` is 48px everywhere.
  - `--tap-xl` is 64px for primary actions.
  - Validator mode buttons are 88px.

### Motion

- **Durations:** `--dur-1` 120ms (press), `--dur-2` 200ms (state), `--dur-3` 320ms (sheet, stamp).
- **Easing:** `--ease-out` is `cubic-bezier(.2,.8,.2,1)`. `--ease-spring` is for the success stamp only.
- **One orchestrated moment per flow:**
  - The tap result (full-screen colour, stamp pop, or a shake on decline).
  - The top-up success (count-up plus gold burst on the card).
- **Elsewhere:** no entrance animation on scroll.
- `prefers-reduced-motion` turns off all animation and transitions.

### Sound and haptics [built], `apps/web/src/signal.ts`

| Result | Tone (Web Audio, generated with no files) | Vibration |
|---|---|---|
| Paid | Rising two notes, 880 then 1320 Hz, sine, 250ms | 40ms |
| Queued offline | One 660 Hz triangle, 140ms | 30-60-30 |
| Rejected | Two low 196 Hz square buzzes | 90-70-140 |

- There's a sound toggle in the validator header (`aria-pressed`, saved per device).
- Audio is primed on the "Charge tap" click so mobile autoplay rules allow the tone.

## 4. Components

| Component | Status | Notes |
|---|---|---|
| KwanPass card (`.pass`) | [built] | Forest object with a gold chip that has contact lines, an expanded wordmark, the balance in expanded 800, the card number in wide tracking, and a 14px kente weave edge. Tilt and holo are kept, and are off under reduced motion. |
| Cap meter (`CapMeter`) | [built] | A segmented track (one segment per strip) that fills with the weave. It turns gold-heavy at 70% and kola-heavy at 90%. It's `role=progressbar` with the amount left in expanded type. |
| Button | [built] | Primary forest, secondary white with a strong line, and danger kola. 48 / 56 / 64px. Loading shows a shimmer and keeps the label. Press is `scale(.98)`. |
| Segmented control | [built] | Selected is forest-deep with a gold underline weave (`inset -4px`). Validator size is 88px. |
| Amount picker | [built] | 64px tiles with the expanded figure and a GHS unit. |
| Banner / toast | [built] | ok, bad, and warn, each with an icon mark and a 1px tinted border. |
| Low-balance alert | [built] | Under one bus fare is kola `role=alert`. Under two train fares is warn `role=status`, with the bus rides left worked out from the real balance and a link to Top up. |
| Tap result | [built] | Validator only: a full-screen forest, gold, or kola sheet, a 96px stamp, the fare at 54–96px, a details table, and a 64px "Done". |
| Receipt sheet | [built] | Bottom sheet with blur scrim, overscroll contained, focus trapped. |
| Fold (`details.fold`) | [built] | A chevron that rotates on open, replacing the "SHOW/HIDE" text. |
| Glyphs | [built] | Lucide `BusFront`, `TrainFront`, `CarTaxiFront`, `ArrowUpFromLine`, `ArrowDownToLine`, `Banknote` on tinted tiles. Bus is forest, train is a transit blue (`#1d4f8a` on `#e6eef8`), taxi is gold, top-up is solid forest. |
| Tab bar / side nav | [built] | Lucide icons. Active is an ok-tint with a forest underline. Bottom bar on mobile is white with blur, sidebar on desktop at 1024px and up. |
| Taxi meter LCD (`.lcd`) | [built] | Forest object like the card, the fare in kente gold, a weave strip at the bottom, readable labels. |
| Ops stat tiles | [built] | White tiles. "Revenue today" is the hero tile (forest-deep with a gold figure). |
| Empty state | [built] | Dashed card with a title and the next action. |
| Testnet flag | [built] | Warn chip. It collapses to "Testnet" below 420px. |
| Icon button | [built] | 44px round, used for the sound toggle. |

## 5. Key flows

### 5.1 First run and onboarding [built], `/start`

Zero to riding in three real Testnet transactions, on one page (`pages/Onboarding.tsx`):

1. **Passkey wallet.** "Your phone's fingerprint, face, or screen lock becomes the key to your money." Three promises (key stays on the device, only your passkey moves the wallet, KwanPass pays the fee) and an optional first name that only labels the passkey. Smart Account Kit deploys the wallet through the relay. "I already have a KwanPass passkey" reconnects instead.
2. **Card.** A radio pair: **Virtual card** (the gateway picks a free id in 7,000,000–7,999,999 and the back office signs `bind_card` to the new wallet; one card per wallet, rate limited, issued only to an approved smart-account build) or **I have a card** (NFC, QR, or typed number + link code, then `bind_card` after the possession proof).
3. **First top-up.** GHS 20 / 50 / 100 chips, then the KwanPass SEP-24 anchor window with Paystack's test checkout. A three-line progress list follows the real states: pay, anchor sends KGHS, card credited (`top_up_ref`). "Skip for now" is allowed.
4. **Done.** The card (forest object, weave edge) with the live balance, and a receipt list linking all three transactions on Stellar Expert. "Open my card" makes it the card on `/commuter`.

Details:
- **Testnet labelling.** A warn-tone note with a weave edge sits above every step, with the Paystack test numbers. It shrinks to a one-line flag on the done screen.
- **Progress** is an `<ol>` with `aria-current="step"`. It runs across the top on mobile and down a sticky side column from 1024px. Focus moves to the new step's heading when the step changes.
- **Resume.** Progress is kept in `localStorage` (`kwanpass.onboarding.v1`), so a reload resumes the same step.
- **Entry points.** The landing hero's primary action is now **Get your card**. `/commuter` shows a forest callout with a gold button until onboarding is done.
- **Checks.** axe-core (WCAG 2.0/2.1/2.2 A and AA) reports no violations at any step, and Lighthouse accessibility is 100.

### 5.2 Top-up [built: visual; flow unchanged]

1. Pick a method (MoMo or card), using the segmented control.
2. Pick an amount: 20, 50, or 100 GHS tiles.
3. Press **Add GHS 50**, a 56px primary button.
4. The real Paystack or anchor checkout appears in the panel, with a "Waiting for payment…" state that shows a wake notice after 2s.
5. On credit:
   - The balance counts up on the card.
   - A gold burst plays.
   - The success tone and a vibration fire.
   - A receipt sheet appears with a Stellar Expert link.

On mobile, "Top up" and "Show card code" now sit side by side, so the card, both actions, and the cap all fit above the fold at 390×844.

### 5.3 Tap: success and fail [built]

- **Paid:** the screen turns forest with a white check that draws on, "Fare charged", the fare in about 90px type, then transfer discount, cap left, and the Stellar Expert link. The rising chime plays with a 40ms buzz.
- **Queued offline:** the screen turns kente gold with dark ink, "Queued", and the fare priced locally. A single tone plays with a double-tap vibration.
- **Rejected:** the screen turns kola red, the stamp shakes, "Tap rejected" shows with the reason from `explainError` (for example cap reached, card blocked, low balance), and a low double buzz plays.
- **Done** is a white 64px button at the bottom, within thumb reach.
- Contrast: white on forest is 6.5:1, white on kola is 6.4:1, ink on gold is 8.4:1.

### 5.4 Low balance [built]

The alert on the card screen comes from the live ledger balance, with no stored flag:
- Under GHS 5 it's kola: "Not enough for a bus fare."
- Under GHS 16 it's warn: "about N bus rides left."

**[spec]:** a push notification when the balance drops after a tap, for the PWA.

### 5.5 Trip history [built: visual]

- Each row has a mode glyph tile, the title, the time in GMT, a "Transfer discount" badge, a signed amount in tabular figures, and the explorer link.
- Tapping a row opens the receipt sheet.

**[built, pass 2]:** rows are grouped under day headings ("Today", "Yesterday", "Thu 26 Nov", by UTC day, same as the contracts). A chip row (All, Bus, Train, Taxi, Top-ups) shows live counts and filters in place. History reads the last 7 days from Soroban events (the RPC's retention) in 4,000-ledger windows, because one far-back range returns empty. Today loads first and refreshes every 12 s. Earlier days load once, after first paint.

### 5.6 Driver earnings and withdraw [built: visual]

- The meter LCD matches the card, with the fare in gold.
- The settlement panel shows Pending and Withdrawn as stat tiles.

**[built, pass 2]:**
- A 7-day earnings chart for the connected driver, summed from `Settle` events (`driver_amount`) on the Testnet ledger. Each bar is labelled for screen readers ("Yesterday: GHS 63.18, 3 trips"). Empty days show an empty bar. No numbers are invented.
- **Withdraw** is a sheet wired to the Settlement contract's v2 `withdraw` and `withdraw_amount`, signed by the driver's connected wallet. It shows the pending balance, a partial or full amount, validates against the balance, and shows the pending / success / failure state with the explorer link. It needs a connected wallet. The hosted `/api/demo/withdraw` is admin-gated, so the UI does not use it. The MoMo cash-out stays simulated on Testnet and says so.

### 5.7 Ops overview [built: visual]

- "Revenue today" is the hero tile, and three tiles count taps by mode.
- Next come the settlement split tiles, the event feed with an empty state, the pending settlement table, and the admin settings, which are read-only from the ledger.

**[built, pass 2]:** the ops view is denser on wide screens (eight metric tiles in one row from 1360px, a two-column working area, a 7-day revenue chart from real fare events). A feed row that was not in the previous read is highlighted in ok-tint with a "New" badge for 8 s. The first read is the baseline, so a fresh page load doesn't flash everything (`feed-diff.ts`, tested).

### 5.8 Driver and Ops sign-in [built]

`SignInPanel` (`pages/SignInPanel.tsx`, state in `signin.ts`):
- **Passkey first.** **Sign in with passkey** is the primary action. If the device has no KwanPass passkey, the panel offers **Create a passkey wallet** with one confirmation.
- **External wallet.** **Use a Stellar wallet instead** keeps the existing wallet kit (Freighter, xBull…).
- **Signed in.** The panel shows a forest key mark, "Passkey wallet", and the short C-address linking to Stellar Expert. It also says who pays the fee.
- **Session.** A passkey session comes back without a prompt on the next visit.

Driver page:
- **Signed out.** The charge button becomes **Sign in to charge GHS …**, which links to the panel. Earnings and Settlement say what signing in shows instead of spinning forever.
- **Passkey actions.** `pay_trip` and the Settlement `withdraw` / `withdraw_amount` are passkey-signed, and the relay pays the fee.

Ops page:
- **Fraud desk.** A passkey operator gets the **Fraud desk**: block or unblock a card, and switch a registered validator on or off. The FareEngine checks the scoped on-chain ops role. If the wallet doesn't hold the role, the desk offers an invite code and the box command an admin runs.
- **Admin controls.** Fares, tariffs, splits, and registering validators stay in the admin controls, signed by an external admin wallet.

### 5.10 Anchor top-up page [built], `/sep24/interactive`

The SEP-24 window that opens from the app (a 440px popup, also fine as a full tab). Served by the anchor business server (`services/anchor/src/page*.ts`), so it carries its own copy of the tokens.

1. **Header.** Kente weave strip, KwanPass mark, and one badge: "Testnet · Paystack test mode". The forest pass shows the card number big (tabular), with "1 KGHS = GHS 1".
2. **Amount.** Chips for 10/20/50/100, plus a free amount (GHS 1 to GHS 1,000). The summary reads You pay, Fee GHS 0.00 (the anchor's `fee_details` is 0), You get N KGHS. Nothing here is estimated.
3. **Method.** Mobile money or Card, as radio cards. MoMo: network tiles (MTN, Telecel, AirtelTigo) and a number field that formats as `055 123 4987`, accepts `+233`/`233`, and switches the network from the prefix. Card: a note that checkout continues on Paystack.
4. **Validation.** Inline, on submit (never on blur: an error shifting the button between mousedown and mouseup would swallow the tap), then live once an error shows.
5. **Pay.** "Pay GHS 20.00" with a lock; while the request runs it spins and is `aria-busy`.
6. **Status timeline.** Payment requested, Approve on your phone (or Enter the code, or Paystack checkout), Payment received, KGHS sent on Stellar, Card credited. Steps follow the anchor's real states (`awaiting_payment`, `paid`/`sending`, `completed`). "Card credited" is done by the pool watcher after the anchor's payment, which this page cannot see, so it stays open and says it is automatic.
7. **Success.** Amount, KGHS, short hash with a copy button and a Stellar Expert link, and "Back to KwanPass" (posts `kwanpass:sep24` to the opener, then closes).
8. **Errors.** Declined or abandoned payments say so and tell the rider that nothing was sent; the form keeps its values on a request error.

Accessibility: WCAG 2.2 AA (axe clean in every state), 48px targets, radio groups with real inputs, `role=alert` errors, a polite live region for step changes, focus moved to the result heading, skip link, reduced motion, forced-colors outlines. No external requests: Archivo is served by the anchor at `/sep24/assets/archivo.woff2`.

## 6. Accessibility and performance

Accessibility:
- All text pairs meet WCAG AA, asserted in tests.
- Focus ring is 3px forest with an offset. Inputs get a 4px forest halo.
- Targets are ≥48px, with 64–88px on the validator.
- `touch-action: manipulation` on controls, and a transparent tap highlight.
- Reduced motion is honoured.
- The sound toggle carries a state label.
- Live regions are kept for balance and tap results.

Lighthouse is mobile-emulated against a local production build (`vite preview`). Reports are in `/workspace/kwanpass-ui-shots/lighthouse/`.

| Page | Perf (before → after) | A11y | Best practices |
|---|---|---|---|
| / (landing, new) | n/a → 97 | n/a → 100 | n/a → 100 |
| /commuter | 80 → 84 → 82 | 100 → 100 → 100 | 96 → 96 → 96 |
| /validator | 83 → 83 → 87 | 100 → 100 → 100 | 96 → 96 → 96 |
| /driver | 82 → 84 → 87 | 100 → 100 → 100 | 96 → 96 → 96 |
| /ops | 76 → 78 → 79 | 100 → 100 → 100 | 96 → 96 → 96 |

Columns are before, pass 1, pass 2. Onboarding / passkey round (`feat/onboarding-passkey`, Stellar-native build): / 97·100·100, /start 84·100·100, /commuter 86·100·100, /validator 83·100·100, /driver 82·100·100, /ops 78·100·100, /wallet 85·100·100 (perf · a11y · best practices). Lighthouse scores move by a few points between runs. Commuter and ops carry more features in pass 2 (history, chart), and the commuter score sits 2 below pass 1 within that noise. The 96 on best practices is the local `vite preview` proxying `/api/health` and `/api/demo/ready` to an API server that isn't running, so two 500s reach the console. It's the same before and after, and it is not in the hosted build.

Code splitting (pass 2): the Stellar SDK (about 650 kB raw) and the wallet kit are now their own chunks. The landing page loads neither (Lighthouse 97, 0 ms TBT). The SDK loads on the product routes, which need it to read the ledger. The wallet kit is imported only when someone taps Connect wallet. The earlier-days history read is deferred 1.5 s so it doesn't compete with first paint.

## 7. Tooling decisions

| Option | Decision | Why |
|---|---|---|
| Design tokens as CSS custom properties | **Adopted** | The repo already has hand-written CSS with tests that read `styles.css`. Tokens give us what Tailwind v4's `@theme` would, without a rewrite four days before submission. |
| Lucide icons (`lucide-react`) | **Adopted** | One consistent stroke set, tree-shaken (only the icons we use ship), with accessible defaults. |
| Fontsource Archivo variable | **Adopted** | Self-hosted, so no render-blocking third-party CSS. Works offline in the PWA, and one file covers width and weight. |
| Motion (framer-motion 11) | **Kept** | Already used for the settlement split. CSS keyframes are used everywhere else, which costs no JS. |
| Tailwind v4 + shadcn/ui + Radix | **Deferred** | A good default for a new app. Here it would mean rewriting about 1,400 lines of CSS plus every component, and re-verifying all flows, before Dec 1. The existing dialog already has a focus trap, Escape to close, and focus return. Revisit after the buildathon if the app grows. |
