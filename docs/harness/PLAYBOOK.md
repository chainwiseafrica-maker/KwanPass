# Harness playbook

When an agent fails on KwanPass, fix the repo so the next agent can see the fact, prove the result, or be stopped. A prompt is a request. `pnpm check` is a fact. This file is the playbook. The map is `AGENTS.md`. The state is `PROGRESS.md`.

## Contract

Every unit is a file in `docs/contracts/`. It states the goal, the output (one pull request into `main`, one commit per unit), the paths that may be written, the paths that must not be touched, `done_when`, and the sensors. Every unit in `done_when` names a test that fails before the change and passes after. If you cannot write that test, do not start. Copy `docs/contracts/_TEMPLATE.md`.

## Map

`AGENTS.md` is pointers only. Architecture is `docs/architecture.md`. Tests are `tests/README.md`. The never-touch list is in `AGENTS.md`. Rules sit next to the code they govern: relay allowlist in `services/gateway/src/policy.ts`, cap in `contracts/fare_engine/src/lib.rs`, Paystack test mode in `services/anchor/src/cash.ts`.

## State

`PROGRESS.md` holds Done (with commit SHAs), Current, Decisions (with dates), Dead ends, Blocked, and Open questions for the owner. If it is not in that file, it did not happen. Read it first. Update it last. One git commit per finished unit is the checkpoint.

## Sensors

`pnpm check` fails fast, in this order:

| Step | Command | Proves |
|---|---|---|
| Format | `cargo fmt --all --check` | Rust layout matches CI |
| Contracts | `cargo test --workspace` | FareEngine, TaxiTariff (including `e2e.rs`), Settlement. `contracts/kwanpass` is excluded |
| Types | `pnpm -r typecheck` | web, gateway, anchor, clients |
| Unit | `pnpm -r test` | Vitest in those four packages |
| Lint | `pnpm --dir apps/web exec eslint src` | `apps/web` only. The other packages have no eslint config |
| Build | `pnpm -r build` | Vite build of the PWA, plus `tsc --noEmit` in gateway, anchor, and clients |

`make check` runs `pnpm check`. The web job in `.github/workflows/ci.yml` runs `pnpm check`. The contracts job still runs format, `cargo test`, `stellar contract build`, and the 128 KiB wasm cap. That wasm step is not inside `pnpm check`. A wasm-size regression is CI-only until a contract adds it.

`pnpm check:e2e` exits 1. It does not start Chrome. The scripts under `apps/web/scripts` and `services/gateway/scripts` are listed in `tests/README.md`.

Chain round trip, when `.env.testnet` exists locally: `scripts/demo-onchain.sh`. It exits non-zero on an amount mismatch and prints Testnet transaction hashes. It is not part of `pnpm check` because it needs Friendbot identities and a live RPC.

Ask of every piece of evidence: could it have come back red? A script that exits 0 without running is not a sensor. `pnpm check:e2e` exits 1 for that reason.

## Walls

Work on a branch off `main`. Write only the paths in the contract. Secrets stay in gitignored `.env`, `.env.testnet`, or `.stellar-cli/`. Testnet only. Do not force-push, delete a branch, or change a deployed contract id in the README or `apps/web/public/kwanpass.*.json` except through `scripts/redeploy-contracts.sh` as contract `01` describes. Do not submit the buildathon form or post publicly. Do not redeploy qns7 or merge into `feat/render-deploy` unless the contract says the lead has gated that step. The lead is Stella Hack. The owner decides the public repo, submission, mainnet, real funds, the core idea or track, and spending. The agent who writes the plan does not sign off its own risk.

## Exits

The lead, not the agent, owns these:

- Green `pnpm check` and a red-before / green-after pair: next unit.
- The same error twice: stop, write it under Dead ends in `PROGRESS.md`, name the missing fact, put that fact where the next agent will read it, then a new agent continues.
- Budget spent: stop and escalate with the one-message format in `docs/HANDOFF.md`.

Do not keep going until it works.

## Reviewer

The builder does not grade the change. Every pull request gets a fresh reviewer who did not write it, with the contract, the diff, and `pnpm check`. The reviewer tries to break it: wrong caller, replay, cap edge, a secret in the diff, a doc that names a removed entry point. Then one simplification pass. The red-to-green tests stay the gate. `.github/PULL_REQUEST_TEMPLATE.md` is the checklist.

## Phases

Define and spec are done for the pilot: `README.md`, `PLAN.md` §5 and §7, and `docs/contracts/`. Do not open a new spec file for a unit that already has a contract. Plan updates go into the contract's `done_when`, not a second plan. Build is red, then green, then refactor. Verify is `pnpm check` plus, for a UI unit, a browser run at a phone width and a desktop width that fails on a console error. Review, then open the pull request. Do not merge it. Ship, for this repo, means the owner submits on 1 Dec and pitches on 4 Dec.

Add a new skill only after a real failure in `docs/harness-log.md` pays for it. The pickup skill is `.cursor/skills/kwanpass-continue/SKILL.md`. `CLAUDE.md` points other agents at `AGENTS.md`.

## Traces

`docs/harness-log.md` records the date, the failure, the missing harness part, and the structural fix. A patched run is not the fix. The fix is a test, a lint, a permission, or a map entry.

## When a run fails

Could a careful person with these files, these commands, and no other briefing have succeeded? If not, the harness is wrong. Wrong task: add a contract. Broke a rule: add it to `AGENTS.md`. Forgot a decision: write it in `PROGRESS.md` with the date. Reported done and the check is red: the check is the gate, the report was early. Touched mainnet, a secret, or a deployed id: the path was outside `scope`. Cannot explain the result: add a row to `docs/harness-log.md`.
