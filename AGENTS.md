# Project instructions

## What this project is
KwanPass — a Stellar/Soroban transport-fare system for Ghana: bus and train tap
fares with a daily cap and a train discount window, plus metered taxi trips with
split payouts, denominated in the KGHS stable asset.

## Commands
- Install web deps: `pnpm --dir web install`
- Run web dev server: `pnpm --dir web dev`
- Test contracts: `cargo test --workspace`
- Build web: `pnpm --dir web build`
- Build contract wasm: `stellar contract build`
- Deploy/testnet: `scripts/testnet-setup.sh` then `scripts/testnet-demo.sh`
  (planned — do not rely on them until they exist)

## Layout
- `contracts/kwanpass` — existing pass contract. **Frozen: do not modify.**
- `contracts/settlement`, `contracts/fare-engine`, `contracts/taxi-tariff`
  — planned; owned by Cursor, not created yet.
- `web/` — Next.js frontend (App Router, TypeScript, Tailwind).
- `scripts/` — testnet setup and demo scripts (planned).
- `docs/` — acceptance criteria, decisions, task briefs.

## Rules
- Run `cargo test --workspace` before saying a contract task is done, and paste the output.
- Do not edit generated files or lockfiles by hand.
- Do not add dependencies without asking.
- New behaviour needs a test that fails before the change and passes after.
- Never commit secrets. Update `.env.example` instead. `.env.testnet` is gitignored.
- Do not change the economics; they live in `docs/DECISIONS.md`.

## Where the truth lives
- `docs/ACCEPTANCE.md` — definition of done. Check work against this, not against style.
- `docs/DECISIONS.md` — economics and architecture. Do not re-litigate.

## Money units
KGHS has 7 decimals. All amounts are integer stroops: `1 GHS = 10_000_000`.
Never use floating point for money.
