status: doing

# 06 — Deterministic storage lifetime test

## goal

The storage lifetime test uses distinct tap sequences regardless of parallel test scheduling.

## scope

`contracts/fare_engine/src/test.rs`, this file, and `PROGRESS.md`.

## never

No production contract changes, deployments, secrets, or merges into the deploy branch.

## done_when

The observed `balance_and_spent_live_for_thirty_days` failure (`Duplicate` instead of `Ok`, at line 810 on `3fcfc90`) passes with explicit distinct sequences. `pnpm check` passes. A fresh reviewer reviews the diff and evidence.

## sensors

`cargo test -p fare_engine balance_and_spent_live_for_thirty_days`, `pnpm check`.

## evidence

Before: assessment log `/tmp/kwanpass-assessment-check-unrestricted.log`, `Duplicate` instead of `Ok`.
After: `/tmp/kwanpass-readiness-unit06.log`, `pnpm check` exit 0; all 39 FareEngine tests passed. Fresh reviewer could not run because the reviewer service reported a usage limit; independent sign-off remains outstanding.
