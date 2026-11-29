# Planning and task breakdown

## Overview

Work is one unit, one commit, one red-then-green test. The deadline is the internal freeze on Tue 1 Dec 2026 15:00 GMT, and the hard outer limit is 22:59 Accra the same day. The pitch is Fri 4 Dec 2026, 12:00–17:00 GMT. The lead confirms those times. Agents do not submit the buildathon form.

## When to use

Use this when a request names more than one outcome, when you are about to touch a second package, or when you are choosing what to do next. The next unit is already ordered. Do not invent a parallel plan that skips `docs/contracts/01-sync-and-redeploy.md`.

## Process

1. Read `PROGRESS.md` Current, Blocked, and Decisions. If the same error failed twice, stop. That is a dead end, not a third attempt.
2. Cut the work into units that each fit in one `docs/contracts/*.md` file. A unit has one `done_when` sensor that can fail.
3. Order them by the filename order already in `docs/contracts/`, not by what looks impressive in a demo.
4. Leave Testnet drives, redeploys, and merges into `feat/render-deploy` on the lead's list. Agents record hashes only when the unit says the lead has already driven the flow.
5. Drop scope in the order in `PLAN.md` §5 if the freeze is the constraint: the separate MTN sandbox first, then a visitor USDC path that does not exist, then SEP-24 withdraw, then Anchor Platform's webhook fallback, then NTAG 424 DNA SUN. Do not drop the three contracts, the relay, the passkey wallet, Web NFC or its QR stand-in, or `top_up_ref`.
6. Write the plan into the contract file or into `PROGRESS.md` Follow-ups. Do not start the second unit in the same commit.

Known follow-ups already recorded, not started: the gateway pool watcher behavior, `tap_batch` burn-on-failure, a max amount on `TapGrant`, and returning `MAX_BATCH` to 40 after the legacy `TapSeen` read is removed.

## Common rationalizations

- "Too small to test." A tiny unit is still a unit. "Fix the label" without a Vitest or a doc sensor becomes a drive-by edit.
- "It should pass now." A plan that assumes `pnpm check` is green without this branch's run is how snapshot diffs get committed.
- "I'll add tests later." A breakdown that schedules tests after the feature commits will not get them before the freeze. The test is the first slice.
- "We can do the redeploy in the same PR as the fix." The live wasm hash is a lead decision. Contract `02` is on `main` and was not deployed. Keep it that way until the contract says otherwise.
- "The owner should decide this." Dr Winner decides the public repo, submission, mainnet, real funds, the core idea, spending, and irreversible git actions. Stella Hack decides the rest. Do not stop a reversible Testnet change to ask the owner.

## Red flags

- A branch that edits contracts and the PWA and the anchor because they "belong to one story".
- `status: done` on two contract files in one commit.
- A plan that needs a secret, a mainnet key, or a force-push.
- Estimating the work in days. Name the files and the tests instead.

## Verification

The plan lists ordered units, each with a failing test name and a `never` list. The branch you open contains only the unit you claimed. `PROGRESS.md` Current matches the file you are actually in.
