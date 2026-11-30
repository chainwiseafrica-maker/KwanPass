# KwanPass

One KGHS balance for an Accra commute, on Stellar Testnet. FareEngine holds the pool and the rules, TaxiTariff meters the trip, Settlement splits the fare. The web app is a passkey PWA; the gateway relays fees; the anchor does SEP-24 with Paystack in test mode. Internal submission freeze Tue 1 Dec 2026 15:00 GMT, hard outer limit 22:59 Accra the same day. Pitch Fri 4 Dec 2026, 12:00–17:00 GMT, at Payaza Africa, Accra. Confirm those times against the official rules page; the lead owns that confirmation. Owner: Dr Winner.

Read `PROGRESS.md` first. Update it last.

## Layout

`contracts/fare_engine`, `contracts/taxi_tariff`, and `contracts/settlement` are the Cargo workspace. `contracts/kwanpass` is a superseded draft, excluded in the root `Cargo.toml`. `apps/web` is the PWA. `services/gateway` is the fee relay, card issuer, and pool watcher. `services/anchor` is the SEP-24 anchor. `packages/kwanpass-clients` holds the TypeScript clients and fare helpers.

## Check

`pnpm check` fails fast, in order: `cargo fmt --all --check`, `cargo test --workspace`, `pnpm -r typecheck`, `pnpm -r test`, `pnpm --dir apps/web exec eslint src`, `pnpm -r build`, `node scripts/check-docs.mjs`. `make check` calls it. The contracts job in `.github/workflows/ci.yml` also runs `stellar contract build` and rejects a wasm over 128 KiB. `pnpm check:e2e` is separate and runs the mocked Playwright smoke (`apps/web/e2e`). See `tests/README.md`.

## Read next

Cold start: `docs/HANDOFF.md`. How to work: `docs/harness/PLAYBOOK.md`. Next unit: the first `docs/contracts/*.md` in filename order whose status is `todo`. Skip `status: template`. Architecture: `docs/architecture.md`. Audit: `docs/AUDIT.md`. Tests: `tests/README.md`. Product overview: `README.md`.

## Rules next to the code

- `contracts/RULES.md` — auth, storage TTL, amounts, upgrades.
- `apps/web/RULES.md` — the PWA. There is no `frontend/` directory.
- Gateway allowlist: `services/gateway/src/policy.ts`. Anchor cash-out gate: `services/anchor/src/cash.ts`.

## Skills

Resume: `.cursor/skills/kwanpass-continue/SKILL.md`. UI polish: `.cursor/skills/kwanpass-ui-craft/SKILL.md` (Daylight Kente; helpers under `.agents/skills/`). Stage skills: `.cursor/skills/test-driven-development/SKILL.md`, `.cursor/skills/spec-driven-development/SKILL.md`, `.cursor/skills/planning-and-task-breakdown/SKILL.md`, `.cursor/skills/browser-testing/SKILL.md`, `.cursor/skills/security-and-hardening/SKILL.md`, `.cursor/skills/code-simplification/SKILL.md`, `.cursor/skills/code-review/SKILL.md`.

## Never touch

Dr Winner decides only: making the repo public, the buildathon submission or any public post under his name, mainnet or real funds, changing the core idea or track, spending real money, private keys not provided for Testnet, and irreversible repo actions (force-push of shared history, deleting repos). Everything else that can be reversed is the lead's decision. The lead is Stella Hack. An agent does not redeploy qns7 or merge into `feat/render-deploy` unless the contract it is on says the lead has gated that step.

Committed env templates, with no secret keys, are `.env.example`, `deploy/.env.example`, and `services/anchor/platform/dev.env`. Do not commit a secret or a `.env` file. Deployed contract ids in `README.md` and `apps/web/public/kwanpass.*.json` change only through `scripts/redeploy-contracts.sh`, as `docs/contracts/01-sync-and-redeploy.md` describes.

## Working rules

One small unit, one commit, a test that failed before the change and passes after. Not done until `pnpm check` is green. The same error twice: stop, write it under Dead ends in `PROGRESS.md`, and escalate. The author of a change does not sign it off. A fresh reviewer gets the contract, the diff, and `pnpm check`.
