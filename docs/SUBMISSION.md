# Owner's submission checklist

This is the preparation checklist from `PLAN.md` §7. Boxes remain open until the named evidence is checked for the final revision. Creating this document does not verify a live demo, CI, publishing, or delivery.

Internal freeze: Tue 1 Dec 2026 15:00 GMT. Hard outer limit: 22:59 Accra the same day. Pitch: Fri 4 Dec 2026, 12:00–17:00 GMT, at Payaza Africa, Accra.

confirm against the official rules page; the lead owns confirmation

- [ ] Public GitHub repo — Dr Winner decides whether to make `dr-winner/KwanPass` public or publish a mirror. Keep this unchecked until that decision and publication are complete. Verify no secrets or private material will be exposed before any owner-approved release.
- [ ] README — final problem/solution, honest architecture diagram, real Testnet functionality versus test-mode services, run instructions, canonical contract ids and Stellar Expert links, and the lead's current demo transaction hashes.
- [ ] Canonical ids and source verification — compare the app configuration and README with the deployed Testnet contracts; verify wasm/source evidence. Contract `01` owns live-drive proof. Do not edit ids or redeploy as part of checklist preparation.
- [ ] Tests and CI — `pnpm check` exits 0 on the final revision; the five contract `05` regression tests pass; GitHub CI is green, including the contract wasm-size check. Record commit, commands, and results. A local check is not a CI result, and `pnpm check:e2e` currently does not establish a passing browser suite.
- [ ] Demo video — owner-reviewed 2–3 minute recording and backup clips, following [DEMO_SCRIPT.md](DEMO_SCRIPT.md). Show passkey, SEP-24 test payment, bus/train receipts, approved taxi charge, withdrawal, and Ops; identify edited waits and test-mode money. Check playback before delivery. Only the owner authorizes posting or submission.
- [ ] Deck — owner-reviewed Dec 4 deck based on [PITCH.md](PITCH.md), with supported claims, working evidence links, the four lead-provided criteria, confirmed timing, and an honest partner/production roadmap. Confirm Instaward terms before quoting an ask as eligible.
- [ ] Security checklist — fresh reviewer checks authorization on state-changing entry points, admin keys absent from the browser, relayer credentials server-side, no committed secrets, no PII on-chain, contract TTL readiness for Dec 4, the admin-only upgrade path and lack of timelock, and clear unaudited/Testnet disclosure. Include the taxi grant's missing fare lock/expiry and test-only KYC limitations; do not inherit checkmarks from the plan.
- [ ] Final owner review — reconcile outstanding blockers, confirm official rules and all required artifacts with the lead, then have Dr Winner open and complete the buildathon form. Agents do not open the form, upload the video, post publicly, or submit.

The owner submits. Agents do not.
