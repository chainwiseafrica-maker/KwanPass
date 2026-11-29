# Code review

## Overview

The author of a change does not sign it off. A review covers the contract file, the diff, and a `pnpm check` the reviewer can see. Findings name `file:line`. Testnet only. No redeploy, no mainnet, no secrets.

## When to use

Use this before you call a unit done, and when you are asked to review someone else's branch. Use `docs/AUDIT.md` as the list of known holes so you do not re-report a TTL fact as a new bug without saying it is already recorded.

## Process

1. Read the unit's `goal`, `never`, and `done_when`. Reject a diff that touches a path the unit forbids, including contract ids, `.env` files, and `feat/render-deploy`.
2. Check the test went red. The pull request should quote the failure. A test added after a passing edit does not prove the sensor works.
3. Walk auth, amounts, and TTL using `contracts/RULES.md`. For the PWA, walk the states in `apps/web/RULES.md`: passkey missing, gateway missing, pending, rejected signature, explorer link.
4. Check the relay allowlist still matches the functions the UI sends. `services/gateway/src/policy.ts` is the list.
5. Run `pnpm check` yourself when you can. Do not trust a pasted log you did not run if the branch has moved.
6. Write the review as defects with severity and `file:line`, then open questions. Do not rewrite the branch inside the review.

Severity: High means a stolen key or a public caller can move KGHS or replace wasm. Medium means funds or availability break after a TTL, a retry, or a driver-chosen meter. Low means a bad message, a stale doc, or a grief that needs a prior signature.

## Common rationalizations

- "Too small to test." Small diffs are where a 502 leaks a seed and where a cap test asserts the wrong status. Read the assertion.
- "It should pass now." `cargo test` can pass and still rewrite snapshots. Look at `git status`.
- "I'll add tests later." A review that approves on that sentence is the author signing their own IOU. Send it back.
- "The live demo works, so the diff is fine." qns7 can be serving the 09:14 UTC build. Review the diff against `main`, not against a memory of the pitch.
- "Security already reviewed this." `docs/AUDIT.md` is a point-in-time note. A new entry point is a new review.

## Red flags

- `require_auth` missing on a new writer.
- `checked_*` replaced with a bare operator on an `i128` amount.
- `extend_ttl` added on a `TapSeen` read. That lets one retry keep the key forever.
- A secret, a `.env` value, or a mainnet passphrase in the diff.
- The author merging their own pull request, or an agent merging into `feat/render-deploy`.

## Verification

The review names the commit SHA, the `pnpm check` exit code, and whether snapshots were clean. Every High finding has `file:line` and the test that should have caught it. Approve only when `done_when` is true in the tree you read.
