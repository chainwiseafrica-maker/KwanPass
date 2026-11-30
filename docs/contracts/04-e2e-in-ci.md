status: done

# 04 — Playwright in CI, able to go red

## goal

A pull request goes red when the PWA throws a console error or a hydration warning, on a phone-sized viewport and a desktop viewport, without a secret and without Stellar Testnet.

## output

One pull request into `main`. A CI job runs the new suite. The existing scripts under `apps/web/scripts` stay as manual Testnet drives. Do not point CI at them.

## scope

`apps/web` Playwright config and a new spec. `.github/workflows/ci.yml` (add a job; do not remove the contracts job or the `pnpm check` step). `package.json` may add a script. Keep `check:e2e` exiting 1 until this suite is what it runs, and then point `check:e2e` at the new suite only. `tests/README.md`. `PROGRESS.md`.

## never

Do not require `VALIDATOR_SECRET`, `WALLET_SECRET`, `OPS_INVITE_CODE`, `CHANNELS_API_KEY`, or a live qns7 URL. Do not commit screenshots of a funded account. Do not weaken `pnpm check`.

## done_when

1. Playwright runs in CI against `vite preview` or the dev server, with the RPC mocked so the job does not call `soroban-testnet.stellar.org`. Two viewports: 390×844 and 1280×800. Capture a screenshot on failure. Fail the run if any console message is `error` or if the text `Hydration` appears in a console warning.

2. Prove it can go red. In the pull request, show a CI log (or a local log of the same command CI runs) where a temporary `console.error("harness-red")` in the app fails the job. Remove that line in the next commit. The green CI run on the pull request is the after. A job that never fails is not done.

3. The spec does not import `apps/web/scripts/e2e-*.mjs`. Those files need Chrome at `/usr/bin/google-chrome`, a server on port 5180, and Testnet. `tests/README.md` says which command CI runs, and that the old scripts are still manual.

Use the mocked RPC, not Testnet. Testnet is not deterministic here, and the old scripts need secrets.

## sensors

The new CI job, red on the temporary console error, green after it is removed. `pnpm check` still green.

## status

todo
