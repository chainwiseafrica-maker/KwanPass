# Project instructions

KwanPass is a Stellar Testnet tap-to-pay fare system for Ghana: one KGHS balance
pays Aayalolo bus, train, and metered taxi. Soroban contracts enforce the daily
cap and the bus-to-train discount, then split each fare to operator, driver,
union, and platform.

## Assumptions

- KGHS is a Stellar Asset Contract. 1 GHS = 10_000_000 stroops. No floating point.
- Economics live in `docs/DECISIONS.md`. Do not change them in code.
- Time comes only from `env.ledger().timestamp()`.
- `contracts/kwanpass` stays as it is. Do not edit `web/`.
- Network is Testnet only. SDK pin is the Testnet row on
  https://developers.stellar.org/docs/networks/software-versions
  (`soroban-sdk` 30.0.0-rc.1, Stellar CLI 30.0.1, target `wasm32v1-none`).

## Working rules

- Ask instead of guessing when a rule is not in the docs or in `docs/DECISIONS.md`.
- Plan the storage keys, auth, and tests before editing a contract.
- Keep each change small and covered by a test.
- Do not claim a contract task is done until `cargo test --workspace` passes.
  Paste the test output.
- If two fixes in a row fail, stop and re-plan before the third attempt.
- Prefer a short answer that names the command, the result, and any limit.

## Stellar rules

- Build with `stellar contract build` (wasm32v1-none). Do not call `cargo build --target wasm32v1-none` directly.
- `require_auth` on every privileged call.
- Checked arithmetic on every amount.
- Persist card balances and daily spend. Call `extend_ttl` on those entries.
- Take ledger time only from `env.ledger().timestamp()`.

## Commands

- Test contracts: `cargo test --workspace`
- Build contract wasm: `stellar contract build`
- Check scripts: `bash -n scripts/*.sh`
- Deploy and demo: `scripts/testnet-setup.sh` then `scripts/testnet-demo.sh`
- Web app and API: `pnpm install`, `scripts/export-demo-env.sh`, `pnpm dev`
- Workspace checks: `pnpm -r typecheck`, `pnpm -r test`, `pnpm -r build`
- Legacy Next app (do not edit): `pnpm --dir web install`, `pnpm --dir web dev`, `pnpm --dir web build`

## Layout

- `contracts/kwanpass` — existing pass contract. Do not modify it. It is
  excluded from the Cargo workspace because it pins `soroban-sdk` 30.0.0 and
  that cannot resolve beside the Testnet pin `30.0.0-rc.1`.
- `contracts/fare_engine` — custodial KGHS pool, caps, discount, tap, tap_batch.
- `contracts/taxi_tariff` — versioned meter, quote, pay_trip.
- `contracts/settlement` — bps splits, accrual, instant taxi payout, withdraw.
- `web/` — legacy Next.js frontend. Do not edit it.
- `packages/kwanpass-clients` — generated Testnet bindings and fare helpers.
- `apps/web` — React + Vite PWA for commuter, validator, driver, and ops.
- `services/api` — top-up webhooks, sandbox checkout, and cash-out.
- `scripts/` — Testnet setup, demo, binding generation, and demo-key export.
- `docs/` — acceptance, decisions, testnet record.

## Where the truth lives

- `docs/ACCEPTANCE.md` — definition of done.
- `docs/DECISIONS.md` — economics and architecture.

## Secrets

Never commit secrets. Update `.env.example` when a new variable is required.
`.env.testnet` is gitignored.
