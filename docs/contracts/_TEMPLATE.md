# Contract template

status: template

## goal

One sentence. What changes for a rider, a judge, or the next agent.

## output

One pull request into `main`. One commit per unit. Do not merge.

## scope

Paths this unit may write. Anything not listed is out of scope.

## never

Mainnet. Secrets, secret keys, `.env` files. Deployed contract ids in `README.md` and `apps/web/public/kwanpass.*.json`, except where a contract names `scripts/redeploy-contracts.sh`. Force-push. Deleting branches. Submitting the buildathon form or posting publicly. Redeploying qns7 or merging into `feat/render-deploy`, unless this contract explicitly says the lead (Stella Hack) has gated that step.

## done_when

Every unit names a test that fails before the change and passes after. Paste both outputs in the pull request. `pnpm check` is green. `PROGRESS.md` is updated.

## sensors

`pnpm check`, plus any command named above.

## status

`template`. This file is not a unit. A real contract uses `todo`, `doing`, or `done`. The next agent skips `template`.
