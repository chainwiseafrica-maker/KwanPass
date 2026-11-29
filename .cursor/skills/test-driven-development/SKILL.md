# Test-driven development

## Overview

KwanPass changes land with a test that failed before the edit and passes after it. Contract rules are Rust tests on `soroban-sdk` 30.0.0. App and service rules are Vitest. `pnpm check` is the gate. A green run that never went red does not count.

## When to use

Use this for every behavior change in `contracts/`, `apps/web`, `services/gateway`, `services/anchor`, and `packages/kwanpass-clients`. Skip it only for a docs-only unit whose contract says there is no runtime test. A docs unit that adds a scanner still starts with the scanner failing.

## Process

1. Name the behavior in one sentence. Point at the entry point or the function (`tap_seq`, `cashOutReady`, `explainError`).
2. Write the test first. Contract tests live next to the crate (`contracts/fare_engine/src/test.rs`, `contracts/taxi_tariff/src/e2e.rs`). TypeScript tests sit beside the module (`*.test.ts`).
3. Run that test and keep the failure. `cargo test --workspace <name>` or `pnpm --filter <pkg> test -- <name>`. Paste the red line into the unit notes.
4. Change the smallest amount of production code that turns that failure into a pass. Do not edit a second contract "while you are there".
5. Run `pnpm check` from the repo root. `cargo test` rewrites `contracts/*/test_snapshots/`. Restore those files unless the snapshot is the change. `git checkout -- contracts`, and delete untracked snapshot JSON.
6. Update `PROGRESS.md` last, with the test name and the commit.

Amounts in tests are stroops (`1 GHS = 10_000_000`). Time in contract tests is `env.ledger().timestamp()`, not the wall clock. Gateway tests must not embed a live secret. A 56-character `S` + 55 Crockford characters is enough to hit the log redact.

## Common rationalizations

- "Too small to test." The last small miss was a 502 body that echoed an upstream seed. `upstream_errors_are_not_echoed` is the counterexample. If the sentence is worth shipping, it is worth a test that fails when the sentence is false.
- "It should pass now." Run it. Soroban snapshot files change under a passing suite, and a test that was not executed is not green.
- "I'll add tests later." Later is after the freeze (Tue 1 Dec 2026 15:00 GMT). The red test is the first commit of the unit, not a follow-up.
- "The contract test harness is heavy, so a TypeScript mock is enough." A fare, cap, auth, or TTL rule is only proved in `cargo test`. A mocked client cannot see `require_auth` or storage TTL.
- "The existing tests already cover it." Name the assertion. `daily_cap_partial_then_rejected` asserts a charge of 0, not a rejected call. Read the test before you reuse the name.

## Red flags

- Production code edited before the new test exists.
- `#[ignore]`, a skipped Vitest, or a test that only asserts `toBeDefined`.
- A contract change with no `cargo test` line, or a UI change with no Vitest line and no browser note in `tests/README.md`.
- Snapshot JSON staged alongside an unrelated fix.
- `contracts/kwanpass` added back into the workspace so "its tests run too".

## Verification

The named test fails on the parent commit and passes on the branch. `pnpm check` exits 0. `git status` shows no `test_snapshots` noise. The pull request body quotes the red line and the green line.
