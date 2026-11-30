# Test layers

`pnpm check` is the local gate. It matches the JavaScript steps that `.github/workflows/ci.yml` used to list one by one, and it includes the Rust format and test steps. The contracts job in CI still does one thing `pnpm check` does not: `stellar contract build` and a 128 KiB cap on `fare_engine.wasm`, `taxi_tariff.wasm`, and `settlement.wasm`.

Run from the repo root after `pnpm install --frozen-lockfile`.

| Layer | Command | Where | What red means |
|---|---|---|---|
| Rust format | `cargo fmt --all --check` | workspace members | A `.rs` file is not formatted. First step of `pnpm check`, so later steps do not run. |
| Contract tests | `cargo test --workspace` | `contracts/fare_engine`, `contracts/taxi_tariff` (`test.rs` and `e2e.rs`), `contracts/settlement` | An on-chain rule failed. On 29 Nov 2026, `main` at `b4bf3e5`: fare_engine 33 passed, settlement 13 passed, taxi_tariff 14 passed. `contracts/kwanpass` is excluded in the root `Cargo.toml` and does not run. |
| Wasm size | CI contracts job only | `target/wasm32v1-none/release/*.wasm` | A contract wasm is over 128 KiB. Needs the Stellar CLI 30.0.1, the same pin as CI. Not part of `pnpm check`. |
| Types | `pnpm -r typecheck` | `@kwanpass/web`, `@kwanpass/gateway`, `@kwanpass/anchor`, `@kwanpass/clients` | `tsc --noEmit` failed. |
| Unit | `pnpm -r test` | Vitest in those four packages | A TypeScript test failed. |
| Lint | `pnpm --dir apps/web exec eslint src` | `apps/web/src` | ESLint failed. Gateway, anchor, and clients have no eslint config, so they are not linted. |
| Build | `pnpm -r build` | Vite production build of the PWA. The other three packages' `build` script is `tsc --noEmit` again. | The bundle did not build. |
| Docs | `node scripts/check-docs.mjs` | `README.md`, `PLAN.md`, and `docs/**/*.md` outside archive/contracts/harness-log | A removed payment-service or entry-point string reappeared, or `docs/SECURITY.md` lost `upgrade is admin-only`. |

`make check` runs `pnpm check`, which ends with the docs check.

`cargo test` rewrites `contracts/fare_engine/test_snapshots/` when an `Env` drops. The Soroban SDK writes the file. The tests do not compare it. On 29 Nov 2026 a clean run changed sequence numbers in that JSON and still passed. Restore with `git checkout -- contracts`. Commit a snapshot only when the contract behaviour changed on purpose.

`bash -n scripts/*.sh` is in the README and is not in `pnpm check` or CI.

## `pnpm check:e2e`

The command exits 1 and prints a pointer at this file. It does not launch a browser. That is deliberate.

The existing scripts cannot run as a headless check from a clean clone:

- `apps/web/scripts/e2e-onboarding.mjs`, `e2e-commuter-topup.mjs`, `e2e-driver-passkey.mjs`, `e2e-ops-passkey.mjs`, `e2e-sep24-page.mjs`, `e2e-validator.mjs`, `e2e-validator-main.mjs`, `e2e-wallet.mjs`, `e2e-recovery-refund.mjs`, `capture.mjs`, `capture-wave3.mjs`, `capture-wave4.mjs`, and `rehearse-wave5.mjs` import Playwright and call `chromium.launch` with `executablePath` set to `CHROME`, `CHROME_PATH`, or `/usr/bin/google-chrome`. They do not use Playwright's downloaded browser. `pnpm install` does not install Chrome. `e2e-recovery-refund.mjs` opens `/wallet?preview=recovery` and `/ops?preview=refund` on the Vite server, screenshots desktop and mobile widths, and exits 1 on a page error or a console error. The `preview` query exists only in `import.meta.env.DEV`. The on-chain refund proof is `scripts/recovery-refund-e2e.sh`, which signs with the stellar identity `admin` and stops if that identity is missing.
- They open `BASE` (default `http://localhost:5180` or `http://127.0.0.1:5173`). Nothing in `pnpm check:e2e` starts Vite.
- The flows sign a passkey, deploy a smart account through the relay, and complete a Paystack test-mode top-up on Stellar Testnet. That needs the public qns7 gateway or a local gateway with `CHANNELS_API_KEY` and the role secrets. Those secrets are not in the repo.
- `services/gateway/scripts/e2e-tap.ts` reads `VALIDATOR_SECRET`. `services/gateway/scripts/e2e-testanchor.ts` reads `WALLET_SECRET`. `apps/web/scripts/e2e-ops-passkey.mjs` reads `OPS_INVITE_CODE`. `apps/web/scripts/measure-batch.ts` reads `VALIDATOR_SECRET`.
- `e2e-onboarding.mjs` logs `pageerror` and still exits 0 if the steps pass. A console error or a hydration warning does not fail the script.
- `.github/workflows/ci.yml` does not invoke any of them.

Do not point `pnpm check:e2e` at a no-op that exits 0. A deterministic Playwright job, with mobile and desktop viewports, screenshots, and a hard fail on console or hydration errors, is `docs/contracts/04-e2e-in-ci.md`.

## Contract 05 pitch kit

`pnpm --filter @kwanpass/clients exec vitest run src/pitch-kit.test.ts` runs the five named contract sensors and seed adapter checks offline; these are also included in `pnpm check` through the clients package. `seed_is_idempotent` uses a fake chain client and proves two calls with the same payment ref submit only once, including with a fresh client wrapper. `demo_script_matches_the_app`, `readme_diagram_matches_the_layout`, `pitch_names_only_the_lead_criteria`, and `submission_checklist_is_the_owners` check the presentation artifacts. The diagram test also rejects directing the anchor's KGHS payment into the gateway: funds go to the FareEngine pool and the gateway watches them.

All five named tests failed before the contract 05 changes: missing seed module, stale demo wording, wrong payment arrow, and missing pitch/submission files. These tests do not exercise passkeys, a live payment, or a browser journey. `scripts/seed-demo.mjs` is optional Testnet preparation; usage and prerequisites are in `docs/DEMO_SCRIPT.md`. It simulates `top_up_ref` before submission and uses the persistent chain ref, not a local receipt cache. No live seed or contract `01` drive was performed for this unit.

## Testnet round trip

`scripts/demo-onchain.sh` needs `.env.testnet` from `scripts/testnet-setup.sh` or `scripts/export-demo-env.sh`. It checks bus, discounted train, taxi, and withdraw amounts and exits non-zero on a mismatch. It prints transaction hashes. It is not part of `pnpm check`.
