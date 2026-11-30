status: done

# 08 — Resume top-ups and identify the exact credit

## goal

Reloading either top-up screen resumes the pending payment; only the watcher-confirmed credit for that payment and card completes it.

## scope

`apps/web/src/topup*`, `apps/web/src/useTopUp.ts`, `apps/web/src/gateway.ts`, `apps/web/src/pages/Commuter.tsx`, `apps/web/src/pages/Onboarding.tsx`, `services/gateway/src/watcher*`, `services/gateway/src/server.ts`, `services/gateway/src/main.ts`, this file and `PROGRESS.md`.

## never

No secrets, contract changes, or success inferred solely from a balance change. Old gateways without credit evidence must leave the payment pending.

## lead_gate

2026-11-30 — Stella Hack (via owner instruction on chat) gates merging this branch into `feat/render-deploy` and redeploying qns7 web + gateway so resumable top-ups go live. No contract-id change. No mainnet.

## done_when

Tests prove persistence across reload, network/card scoping, wrong-payment and wrong-card credit refusal, and watcher receipts persisted only after successful chain confirmation. Both top-up screens use the same tracking logic. `pnpm check` passes; independent review required.
