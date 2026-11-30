status: doing

# 07 — Rider approval for a separate taxi driver

## goal

A driver shares a trip request and the card owner signs the existing one-debit authorization on their own phone.

## scope

`apps/web/src/taxi-approval*`, `apps/web/src/pages/TaxiApproval*`, `apps/web/src/pages/Driver.tsx`, `apps/web/src/signin.ts`, `apps/web/src/App.tsx`, `apps/web/RULES.md`, this file and `PROGRESS.md`.

## never

No contract change, deployment, mainnet, secret, or claim that the current grant enforces a maximum fare or short expiry. The rider must see that limitation before signing. A scan does not authorize a debit.

## done_when

Tests reject invalid request addresses, card ids and meter values, refuse a non-owner before signing, and verify the authorization names the requested driver. Rider sees the estimate and grant limitation. Driver can share a QR and link. `pnpm check` and browser smoke pass; independent review remains required.

## evidence

New test initially failed because the approval module was absent (`/tmp/kwanpass-unit07-red.log`). Three tests now pass. `pnpm check` exited 0 (`/tmp/kwanpass-readiness-unit07.log`). Headless Chrome verified valid and invalid requests and the signed-out gate at 390 and 1440 pixels with no console errors. Actual passkey signing remains for the gated live rehearsal. Independent review outstanding (reviewer service usage limit).
