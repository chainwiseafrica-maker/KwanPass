# KwanPass pitch outline

One KGHS balance for an Accra commute, on Stellar Testnet. This outline follows `PLAN.md` §7; it is preparation for the deck, not evidence of a field deployment.

## Schedule to confirm

Pitch: Fri 4 Dec 2026, 12:00–17:00 GMT, at Payaza Africa, Accra. Submission internal freeze: Tue 1 Dec 2026 15:00 GMT. Hard outer limit: 22:59 Accra the same day.

confirm against the official rules page; the lead owns confirmation

## Judging criteria

- Stellar integration (depth and correct use of Soroban, SEPs, anchors, path payments, and the rest of the stack the product actually uses).
- Real-world usefulness and impact for Ghana and Nigeria.
- Innovation and novelty.
- A working demo.

do not invent other criteria

confirm against the official rules page; the lead owns confirmation

## Deck outline

1. **Title and problem.** One balance across bus, train, and taxi. Start with the friction of separate payments and settlement. `PLAN.md` lists possible transport statistics and historical card shortages; verify the underlying sources before putting any number or historical claim on a slide.
2. **Why an integrated fare helps.** Show a bus-to-train transfer and the daily cap. Frame interoperability as the pilot hypothesis; do not claim transport operators have adopted it.
3. **Product demo.** Follow [DEMO_SCRIPT.md](DEMO_SCRIPT.md): passkey, Paystack test-mode SEP-24 top-up, bus, discounted train, rider taxi grant, taxi charge, wallet withdrawal, and Ops. Use prepared devices or an identified backup recording for the two-minute slot.
4. **How Stellar is used.** Use the README diagram once. FareEngine holds fare and cap rules and the KGHS pool; TaxiTariff prices and debits an authorized trip; Settlement accrues shares and pays withdrawals. KGHS is a Stellar asset through its SAC. The SEP-24 anchor handles test-mode deposits/withdrawals; the gateway observes payments and relays sponsored calls. Passkeys authorize the smart-account flow. There is no visitor USDC path-payment flow to demonstrate; do not imply one is implemented merely because the criteria mention path payments.
5. **What is real today.** Three Testnet contracts, PWA routes, device/QR card presentation, replay-aware top-up, fare/cap/transfer rules, rider taxi approval, settlement, and transaction receipts. The live-drive hashes and deployed-build confirmation come from the lead's contract `01` evidence. Automated tests are evidence of code behavior, not a completed live rehearsal. Paystack is in test mode; card colours give no fare benefits; driver earnings become pending before withdrawal.
6. **What needs a partner.** Real cedi custody and redemption, transport acceptance, production identity checks, mobile-money payouts, field operations, and independent review. Current test identity checks are not a production compliance service; NTAG SUN verification is not implemented. The taxi grant permits one debit but has no trip expiry or fare lock, and contract upgrades remain admin-only without a timelock.
7. **Business model.** The current split includes a 1.5% platform share. Operator SaaS and any float-yield arrangement with a licensed partner are proposals from `PLAN.md`, not booked revenue or committed products. Validate costs, partner terms, and rider affordability in the pilot.
8. **Go-to-market.** Proposed first corridor: Aayalolo Adenta/Amasaman, Accra–Tema train, and one taxi union branch. These are outreach targets, not signed partners. Explain the potential usefulness to Ghana and Nigeria without claiming a Nigerian launch or local regulatory approval.
9. **Regulation and partners.** Present a partner-led production plan for review with licensed payment institutions and qualified counsel. Do not claim the prototype is licensed or that a specific legal route has been approved. No mainnet or real funds are part of this submission demo.
10. **Team.** Owner: Dr Winner. Add only verified contributor names, roles, and relevant experience with their agreement. Do not invent team credentials or partner endorsements.
11. **Instaward ask.** Propose a 30-day validation programme: week 1 security review and hardening; week 2 licensed-partner technical scoping on Testnet; week 3 a partner-approved limited field pilot; week 4 report taps, settlement latency, failures, interviews, and remaining production gaps. `PLAN.md` proposes 50 cards and 3 validators and an ask up to US$5k for a first tranche; these remain planning targets, subject to partner agreement and confirmation of current Instaward eligibility and funding rules by the lead. This outline is not an application or a funding commitment.

## Evidence for the presenter

Use [SUBMISSION.md](SUBMISSION.md) to assemble the owner-reviewed package. Keep canonical ids in the README and app config; do not copy a second competing id table into the deck notes. Link actual receipts, distinguish historical deployments from the current one, and label any skipped live step. The lead confirms rules, times, deployment readiness, and the fresh review; the owner decides public release and submits.
