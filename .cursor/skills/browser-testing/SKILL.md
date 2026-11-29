# Browser testing

## Overview

The judge-facing surface is the Vite PWA. Routes are `/`, `/start`, `/commuter`, `/validator`, `/driver`, `/wallet`, and `/ops`. `pnpm dev` serves `http://127.0.0.1:5173` and proxies `/api` to `https://kwanpass-gateway-qns7.onrender.com` unless `VITE_GATEWAY_ORIGIN` is set. A screenshot of a loaded page is not a test. Click the path.

## When to use

Use this when the change is visible: copy, layout, a button, a banner, a route, or a transaction state. Use it after the Vitest that can fail in `jsdom` is already green. Do not use it as a substitute for `cargo test` on a fare rule.

## Process

1. Read `tests/README.md`. `pnpm check:e2e` exits 1 and does not launch Chrome. That is deliberate. The scripts in `apps/web/scripts/` call `chromium.launch` with `CHROME` or `/usr/bin/google-chrome`. They need a running Vite server, a passkey, and the public gateway or a local gateway with secrets. They are not the CI suite.
2. For a logic change, extend the existing Vitest (`apps/web/src/pages/*.test.tsx`) so it fails before the fix. Cover the empty, error, and pending states the component already has.
3. For a flow a test cannot sign, run the app against the public Testnet gateway. Exercise the changed control: type, submit, cancel, and open the next route that reads the same card (`kwanpass-demo-card` in `localStorage`).
4. Check both a desktop width and a narrow width when the layout moved. The product shell and the marketing landing do not share a frame (`App.tsx`).
5. Watch the browser console. `e2e-onboarding.mjs` logs `pageerror` and still exits 0. A hydration warning or a failed `/api/health` is a failure even when the script is green.
6. Confirm hashes. A successful charge renders `TxLink` to Stellar Expert testnet. Record the hash. Do not invent one.

States the UI already has, and that a change must not drop: passkey unsupported, gateway missing, top-up `pending`, validator outbox `pending`, rejected tap copy via `explainError`, and the Network sheet when the relay is down. There is no dedicated "Freighter is not installed" or "wrong network" screen. The wallet kit is pinned to Testnet inside `apps/web/src/wallet.ts`.

## Common rationalizations

- "Too small to test." A label that says the wrong asset (GHS vs KGHS) is a judge-facing bug. `labels.test.tsx` exists so the small string has a test.
- "It should pass now." The dev server can proxy to a sleeping Render service. Hit `/api/health` and the button. Do not trust the last agent's screenshot.
- "I'll add tests later." Contract `04` is the CI Playwright job. Until that unit is done, the Vitest you can run today is the test, and "later" means the suite stays manual.
- "Playwright exited 0." Those scripts do not fail on console errors, and `pnpm check:e2e` does not run them. Read the script before you cite it.
- "The live site is enough." qns7 is `feat/render-deploy` at last-modified 09:14 UTC on 29 Nov 2026. `main` can be ahead of it. Say which origin you clicked.

## Red flags

- Claiming a flow works because the HTML shell returned HTTP 200.
- A passkey or Paystack step that needed a secret committed into the repo.
- Testing a mainnet passphrase, or pointing `Networks.TESTNET` at a public network.
- Ignoring a console error because the happy path still painted.

## Verification

Name the URL, the route, the click, and what the next screen showed. Quote any console error. Vitest for the changed component is green, and `pnpm check` is green. If Chrome or a passkey was unavailable, say that, and do not call the flow verified.
