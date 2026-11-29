# Spec-driven development

## Overview

A KwanPass unit is a file in `docs/contracts/`. The file states the goal, the files that may change, the files that must not, and `done_when` with a test that can go red. `AGENTS.md` points at the map. `PROGRESS.md` is the state. The code wins when a doc disagrees with it.

## When to use

Use this before writing product code. Use it when a request is larger than one test. Use it when two agents could read the same sentence and edit different files. The harness setup itself is a spec: new docs only, no product edits.

## Process

1. Read `AGENTS.md`, `PROGRESS.md`, and `docs/HANDOFF.md`.
2. Open `docs/contracts/` in filename order. Take the first `status: todo`. Skip `status: template`.
3. Read `goal`, `scope`, `never`, and `done_when`. If you cannot name the test that fails before the change, do not start. Copy `docs/contracts/_TEMPLATE.md` when the lead asks for a new unit.
4. Write only the paths in `scope`. Contract ids in `README.md` and `apps/web/public/kwanpass.staging.json` stay put unless the unit is the redeploy script in `docs/contracts/01-sync-and-redeploy.md`.
5. Implement one `done_when` bullet, with its red-then-green test, as one commit.
6. When every bullet is true, set `status: done` in that file and update `PROGRESS.md` in the same commit. Open a pull request into `main`. Do not merge it.

Current order on 29 Nov 2026: `01` todo (live id check is in; the Testnet drive is the lead's), `02` done, `03` docs truth, `04` e2e in CI, `05` demo and pitch kit.

## Common rationalizations

- "Too small to test." A one-line doc fix that agents will trust still needs the sensor in the unit. Contract `03` starts with an `rg` that exits non-zero while the stale sentences are present.
- "It should pass now." `status: done` without the command output is a claim. Paste the tail of `pnpm check`.
- "I'll add tests later." `done_when` that says "test to follow" is not a unit. Split it or do not open it.
- "The README already specifies it." Several README sentences lag the code (`MAX_BATCH` is 37 in `contracts/fare_engine/src/lib.rs`; older docs still say 40). Read the function, then the doc.
- "The live site is the spec." The qns7 site is built from `feat/render-deploy`, not from `main`. The ids in `kwanpass.staging.json` are the spec for what the app calls. The wasm hash on those ids can lag `main`.

## Red flags

- Editing `contracts/` while the open unit is a docs or CI unit.
- Marking `01` done because the id check passed. The lead's Testnet hashes are still part of `done_when`.
- Changing a contract id, redeploying qns7, or merging into `feat/render-deploy` because the spec feels urgent.
- Implementing from `docs/ACCEPTANCE.md`, `docs/DEMO_SCRIPT.md`, `docs/SECURITY.md`, `docs/DECISIONS.md`, `docs/TESTNET.md`, or `docs/HOSTING.md` while they still carry the stale banner. `docs/HANDOFF.md` says not to.

## Verification

Every `done_when` bullet has a command and an exit code you ran. `pnpm check` is green. `PROGRESS.md` Done names the commit. The pull request lists what the reviewer should try to break.
