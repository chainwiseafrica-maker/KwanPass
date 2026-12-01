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

`pnpm check:e2e` builds the PWA and runs `pnpm --dir apps/web exec playwright test` (same suite as the CI `e2e` job). It uses Playwright's Chromium (`playwright install chromium`), `vite preview` on `127.0.0.1:4173`, and mocked Soroban/Horizon/gateway routes — no secrets and no live Testnet. Viewports are 390×844 and 1280×800. A `console.error` or a console warning containing `Hydration` fails the run; failures keep a screenshot under `apps/web/test-results/`.

The older scripts under `apps/web/scripts/e2e-*.mjs` (and capture/rehearse helpers) stay manual Testnet drives. They still need Google Chrome at `CHROME` / `/usr/bin/google-chrome`, a Vite server, and often secrets (`VALIDATOR_SECRET`, `WALLET_SECRET`, `OPS_INVITE_CODE`, `CHANNELS_API_KEY`). CI does not invoke them.

## Contract 05 pitch kit

`pnpm --filter @kwanpass/clients exec vitest run src/pitch-kit.test.ts` runs the five named contract sensors and seed adapter checks offline; these are also included in `pnpm check` through the clients package. `seed_is_idempotent` uses a fake chain client and proves two calls with the same payment ref submit only once, including with a fresh client wrapper. `demo_script_matches_the_app`, `readme_diagram_matches_the_layout`, `pitch_names_only_the_lead_criteria`, and `submission_checklist_is_the_owners` check the presentation artifacts. The diagram test also rejects directing the anchor's KGHS payment into the gateway: funds go to the FareEngine pool and the gateway watches them.

All five named tests failed before the contract 05 changes: missing seed module, stale demo wording, wrong payment arrow, and missing pitch/submission files. These tests do not exercise passkeys, a live payment, or a browser journey. `scripts/seed-demo.mjs` is optional Testnet preparation; usage and prerequisites are in `docs/DEMO_SCRIPT.md`. It simulates `top_up_ref` before submission and uses the persistent chain ref, not a local receipt cache. No live seed or contract `01` drive was performed for this unit.

## Testnet round trip

`scripts/demo-onchain.sh` needs `.env.testnet` from `scripts/testnet-setup.sh` or `scripts/export-demo-env.sh`. It checks bus, discounted train, taxi, and withdraw amounts and exits non-zero on a mismatch. It prints transaction hashes. It is not part of `pnpm check`.
