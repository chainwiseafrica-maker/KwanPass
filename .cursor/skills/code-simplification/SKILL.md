# Code simplification

## Overview

Simplify only after the behavior test is green. KwanPass is three Soroban contracts, a passkey PWA, a fee relay, and a SEP-24 anchor. A shorter function that changes auth, TTL, or stroop rounding is not a simplification. It is a different product.

## When to use

Use this when a reviewer can point at duplicated logic that already has a test, or when a unit left dead code. Do not use it as a drive-by on a feature branch. Do not use it on the harness audit. Contract `03` is docs, not a refactor.

## Process

1. Start from a green `pnpm check` on the commit you want to simplify.
2. Name the behavior that must stay: the test list. Examples: `cap_remainder_charges_the_rest_then_the_next_tap_is_free`, `stranger_signature_must_not_debit_a_card`, `cashOutReady` only for `sk_test_`.
3. Delete or fold code without changing those assertions. Prefer the helper that already exists (`charge_tap`, `shares_of`, `explainError`, `policyFromConfig`) over a new abstraction.
4. Do not merge the three contracts, do not revive `contracts/kwanpass`, and do not regenerate `packages/kwanpass-clients/generated/` unless the spec changed.
5. Run `pnpm check` again. Restore `test_snapshots/` if only sequence numbers moved.
6. If the diff is a rename wave across `apps/web` and `contracts/`, stop. That is not one unit.

Wasm size is a real constraint. CI rejects a contract wasm over 128 KiB. The Vite build warns when the Stellar SDK chunk exceeds 500 kB. That warning does not fail `pnpm check`. Do not "fix" it by splitting the kit onto the first paint. `wallet.ts` already loads the kit on first connect.

## Common rationalizations

- "Too small to test." A simplification that is too small to test is too small to commit. Leave it.
- "It should pass now." Refactors break TTL bumps and `checked_*` chains in ways the typechecker accepts. Run `cargo test --workspace`.
- "I'll add tests later." You are not allowed to change structure on the promise of a later test. The existing tests must already pin the behavior. If they do not, write the pin first as its own commit.
- "The generated client is ugly." It is generated. Hand-editing `packages/kwanpass-clients/generated/` will be overwritten and can desync the spec.
- "Clippy said so." Clippy is not in `pnpm check`. Apply a lint only when the test still describes the same rule.

## Red flags

- A simplification PR that changes a number, a TTL constant, an error code, or an allowlist entry.
- Removing `require_auth` because the gateway "already checks".
- Collapsing `tap_seq` and `tap_batch` into one path. They disagree on when a failed seq is burned.
- Formatting-only edits mixed with behavior edits so the diff is unreadable.

## Verification

`git diff` shows no behavior change you cannot point at a still-passing test. `pnpm check` exits 0. `cargo fmt --all --check` is clean. The pull request says which tests pin the old behavior.
