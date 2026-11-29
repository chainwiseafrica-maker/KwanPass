# Audit

Read-only audit of `main` at `b4bf3e5` (merge of pull request `#51`) on 29 Nov 2026. No product code was changed. The live site was fetched. The live contract wasm hashes were read from Soroban RPC. Nothing was deployed.

## 1. Stack

| Piece | Where | What it is |
|---|---|---|
| Contracts | `contracts/fare_engine`, `contracts/taxi_tariff`, `contracts/settlement` | Rust, `soroban-sdk = "=30.0.0"` in the root `Cargo.toml`. `contracts/kwanpass` is on disk and excluded from the workspace. |
| Clients | `packages/kwanpass-clients` | TypeScript. `@stellar/stellar-sdk` `17.4.0`. Generated contract clients plus fare helpers. |
| PWA | `apps/web` | React 19, Vite 7, React Router 7, Vitest, ESLint. There is no `frontend/` directory. |
| Wallet | `apps/web/src/passkey.ts`, `apps/web/src/wallet.ts` | Primary: `smart-account-kit` `0.11.0` (passkey smart account). Secondary: `@creit.tech/stellar-wallets-kit` `2.8.0`, loaded on first connect with `defaultModules()` and `Networks.TESTNET`. Freighter is reached through that kit, not a direct dependency. |
| Gateway | `services/gateway` | Node, TypeScript, Zod, `@stellar/stellar-sdk` `17.4.0`, `@openzeppelin/relayer-plugin-channels` `0.21.1`. Fee relay, card issuer, pool watcher. State files are JSON (`issued-cards.json`, `pool-watcher.json`). No database. |
| Anchor | `services/anchor` | SEP-24 business server. SQLite via `node:sqlite` (`ANCHOR_DB`, default `data/anchor.sqlite`). Paystack test mode. |
| Anchor Platform | `render.anchor.yaml`, `deploy/docker-compose.prod.yml`, `services/anchor/platform/` | Stellar Anchor Platform. Postgres (`postgres:15.2` in Compose, Postgres 16 on the Render blueprint). Kafka in Compose. |
| Package managers | root `package.json` | pnpm `10.33.4`, Node 22. Cargo for the contracts. Rustfmt `1.11.0` / rustc `1.100.1` on this machine. |
| Deploy | `render.yaml`, `render.anchor.yaml`, `deploy/` | `render.yaml` is the static web site only. The README says the qns7 stack (web, gateway, anchor) is built from `feat/render-deploy`, not from `main`. `deploy/` is a one-VM Compose kit. |

Network in `apps/web/public/kwanpass.staging.json` and the README: passphrase `Test SDF Network ; September 2015`, RPC `https://soroban-testnet.stellar.org`.

Contract ids in that file, confirmed byte-for-byte on the live URL (see section 5):

| Name | Id |
|---|---|
| KGHS SAC | `CBPEHOG3JMYMP62SQIZCBCYOOWELHXAQT2KU34ORNLBIDAAZCZKIS2QE` |
| Settlement | `CBHJEFN2MZS5UMSER3JKEKSVYFPNU4F2EEFZZNLBVE7PTD3R3TG32HZ5` |
| FareEngine | `CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR` |
| TaxiTariff | `CCH3ZV7ZXCG434JYJ45BEJTYJUE4QHCL6RYN2722JSKXP6LU7WRM5UA5` |

Public role accounts in the same JSON: admin `GD2NU6QJXVPPODWKZBEWLNM4AFAD7DDKSXEOUYWCJVXLZLY4FQBVYSAX`, plus issuer, pool, validator, operator, driver, union, platform. Secrets are not in the file.

## 2. What the product does

One KGHS balance for an Accra commute. FareEngine custodies the pool and prices bus and train. TaxiTariff meters a trip and debits the card. Settlement splits the fare. The rider's passkey is the wallet. The gateway pays fees. The anchor takes a Paystack test-mode payment and the pool watcher credits the card with `top_up_ref`.

`1 GHS = 10_000_000` stroops. Defaults in the README: bus 5.00, train 8.00, train inside 60 minutes of a bus tap 4.00, daily cap 20.00 for bus and train only, taxi `10.00 + 3.00 per km + 0.50 per waiting minute`.

### Flows

| Flow | Route | Wired to |
|---|---|---|
| Marketing | `/` | Static. The hero figure `42.50 GHS` in `apps/web/src/pages/Landing.tsx` is not a balance. |
| Create a passkey card and first top-up | `/start` | Real. Smart Account Kit deploys through the relay. The gateway binds a card with the admin key. Top-up is SEP-24 against the configured anchor, then `top_up_ref`. |
| See a card, show a QR, top up | `/commuter` | Real RPC reads (`balance`, `cfg`, `spent_today`, events). The card id is remembered in `localStorage` (`kwanpass-demo-card`). That key is not a mock balance. |
| Register a phone, tap, sync a batch | `/validator` | Real `tap_seq` / `tap_batch` through the relay when the device key is a registered validator. The outbox is local (`apps/web/src/offline-db.ts`). Live `GET /api/validators/status` returned `enrolmentOpen: false`, so self-enrol is closed on qns7. |
| Meter a taxi and withdraw | `/driver` | Real `pay_trip`, `withdraw`, and `withdraw_amount`. This UI never calls `authorize_tap` (repo search: only the contract, the relay allowlist, and gateway tests). A driver who is not the card owner fails closed on-chain. |
| Operator view and fraud desk | `/ops` | Real reads of splits and pending balances. Passkey ops calls `ops_set_card_blocked` and `ops_set_validator_active`. Admin wallet calls stay on the admin key. |
| Wallet | `/wallet` | Real passkey create, card bind, and top-up. Same gateway path as `/start`. |
| Network sheet | button label Network | Real `/api/health` and `getLatestLedger`. Explorer links for the four contracts. It does not top up. |

History is Soroban RPC `getEvents` for 7 days (`packages/kwanpass-clients/src/history.ts`). There is no indexer.

## 3. Contracts

### Storage

All three contracts use the same ledger-day assumption: `DAY_IN_LEDGERS = 17_280` (5 seconds).

| Tier | Bump | What lives there |
|---|---|---|
| Instance | 7 ledger-days, threshold one day sooner | Admin, config, SAC address, cross-contract addresses. `bump_instance` on calls. A simulation does not persist the bump. |
| Persistent | 30 ledger-days | Balances, spent-today, owners, validators, tariffs, trip hashes, pending payouts, `PayRef`. |
| Temporary | `TapSeen`: 6 ledger-days, and a read does not extend it. `LastBus`: 1 ledger-day. | `contracts/fare_engine/src/lib.rs` lines 20–24 and 464–477. |

`PayRef` stays persistent. The duplicate path returns before `extend_ttl` (`top_up_ref`, lines 712–714). `Split` is not bumped on read or on settle (`contracts/settlement/src/lib.rs` lines 116–121, used at 319 and 346).

### Entrypoints and auth

FareEngine (`contracts/fare_engine/src/lib.rs`): `__constructor`, `set_cfg`, `set_taxi_tariff`, `register_validator`, `set_card_blocked`, `set_ops`, `ops_set_card_blocked`, `ops_set_validator_active`, `top_up_ref`, `bind_card`, `owner_block_card`, `owner_withdraw`, `owner_set_recovery`, `ops_refund`, `tap_seq`, `tap_batch`, `upgrade`, `debit_for_taxi`. Reads: `is_ops`, `owner_of`, `cfg`, `card_blocked`, `spent_today`, `last_bus`, `validator`, `max_batch`, `balance`. Writers call `require_admin`, `require_ops`, `require_ops_or_admin`, `require_owner`, `payer.require_auth`, `validator.require_auth`, or `caller_contract.require_auth` plus the stored taxi address.

TaxiTariff (`contracts/taxi_tariff/src/lib.rs`): `upgrade`, `set_operator`, `set_tariff`, `allow_driver`, `authorize_tap` (holder), `bind_tap` (admin, allowlisted driver, owned card), `quote`, `get_tariff`, `pay_trip` (driver, then `authorize_debit`).

Settlement (`contracts/settlement/src/lib.rs`): `upgrade`, `set_callers`, `set_union`, `set_split`, `settle_instant`, `record_operator_accrual` (`require_settler`), `withdraw`, `withdraw_amount` (recipient). Reads: `pending`, `get_split`.

`upgrade` on all three is `require_admin` then `update_current_contract`. No timelock.

Relay allowlist (`services/gateway/src/policy.ts` lines 117–119): FareEngine `tap_seq`, `tap_batch`, `owner_block_card`, `owner_withdraw`, `ops_set_card_blocked`, `ops_set_validator_active`. TaxiTariff `pay_trip`, `authorize_tap`. Settlement `withdraw`, `withdraw_amount`. `bind_tap` is not sponsored.

### Live wasm versus this tree

The table below is what this audit read at ledger `5992373`. Later the same day FareEngine and TaxiTariff were upgraded in place. The installed hashes now match the tree. See `README.md`.

Soroban RPC `getLedgerEntries` at ledger `5992373` returned the instance wasm hashes. They match the README line blamed to `e046d64` at 06:33 UTC on 29 Nov 2026:

| Contract | Wasm | Matches README | `liveUntilLedgerSeq` |
|---|---|---|---|
| FareEngine | `36476aa8fce009775586651d4dd0db48c6b8df7e3b108beded60a1f361f51692` | yes | `6102929` |
| Settlement | `a7ba739a94cebebe20eb4f40266e66ccaf996f27f8e880ad419c78329d5eee92` | yes | `6102927` |
| TaxiTariff | `2175ddbaf1210df58b23c4acddc1466dc894b6cb4b57e7cd3c536ec38b5c6bb3` | yes | `6102930` |

The KGHS id is `ContractExecutableStellarAsset`, not a wasm hash. Its instance `liveUntilLedgerSeq` was `6102926`.

Those README hashes predate `fd3c6bc` (taxi ceiling, 09:36 UTC), `d3f8028` (replay window, 09:38 UTC), and `6618e7a` (`MAX_BATCH` 37, 09:56 UTC). The live ids are running the published wasm, not a rebuild of `b4bf3e5`. This audit did not disassemble that wasm and did not upgrade it.

Instance TTL remaining at ledger `5992373` was about 110,556 ledgers (under the 7-day bump of 120,960). The contracts are not archived today.

### Security findings

Severity is for the source at `b4bf3e5` unless the row says the live wasm is the older one.

1. **High. Closed in source. The live wasm is not upgraded.** A fraud block did not stop the passkey holder from taking the balance. `ops_set_card_blocked` and `charge_tap` / `debit_for_taxi` already honored `Blocked`. `owner_withdraw` paid any `to` address on a blocked card. It now returns `CardBlocked` (`contracts/fare_engine/src/lib.rs` `owner_withdraw`, the block check at line 813). The owner stores a recovery address with `owner_set_recovery` (line 831), which is owner-only and rejected while the card is blocked. `ops_refund` (line 848) is ops or admin, takes no destination, sends the whole balance to that stored address, zeroes the balance, and emits `CardRefund`. A missing recovery address is `NotRegistered` (code 9). A second call is `InvalidAmount`. The landing page says a blocked card is refused before a fare is taken (`apps/web/src/pages/Landing.tsx` security list). The README FareEngine id still runs the wasm hash from 06:33 UTC on 29 Nov 2026, so the deployed contract still pays `owner_withdraw` on a blocked card.

2. **High.** One admin key upgrades all three contracts and can retarget the money paths. `upgrade` has no timelock (`contracts/fare_engine/src/lib.rs:819-822`, `contracts/taxi_tariff/src/lib.rs:200-204`, `contracts/settlement/src/lib.rs:233-236`). The same key binds any card (`fare_engine` `726-734`), sets the only taxi allowed to debit (`597-600`), and sets who may settle (`settlement` `250-258`). The admin address is in `kwanpass.staging.json`. The gateway process loads `ADMIN_SECRET` (`services/gateway/src/main.ts:47`) and uses it to bind cards and, when enrolment is on, to register validators (`services/gateway/src/server.ts:358-369`).

3. **High.** A bus or train tap does not need the rider. `tap_seq` and `tap_batch` require the validator signature only (`contracts/fare_engine/src/lib.rs:785` and `:829`). Any active validator can charge any `u64` card id. Card ids are shown as QR and printed in the README as demo cards 1001–1040. Live self-enrol is closed (`enrolmentOpen: false` on the status call below), so this needs a validator key that already exists. One leaked device key is enough.

4. **Medium.** `PayRef` is not bumped when the duplicate call returns (`contracts/fare_engine/src/lib.rs:712-714`). After the persistent TTL (30 ledger-days from the write) the same ref can `credit_card` again if the payer signs. The pool watcher signs as the pool. A retry of an old receipt after expiry double-credits. The live wasm hash predates the commit that stopped extending this key on read, so the deployed behavior can differ. Not disassembled.

5. **Medium.** Settlement `Split` keys are not extended when a fare is split (`contracts/settlement/src/lib.rs:116-121`). Thirty ledger-days after the last `set_split`, accruals fail with `NotConfigured` even if the operator is active. Instance data dies about 7 ledger-days after the last committed bump. Nobody querying the RPC keeps it alive.

6. **Medium.** `authorize_tap` stores the driver address and no maximum (`contracts/taxi_tariff/src/lib.rs:49-52` and `:269-275`). `pay_trip` then lets that driver pick metres and wait up to the ceiling (`113-128`, `181-183`). The web app never calls `authorize_tap`, so the driver page cannot complete this grant. The hole is on the contract, and the happy-path UI is unwired. It fails closed today.

7. **Medium.** `tap_batch` calls `remember_tap` before `charge_tap` (`contracts/fare_engine/src/lib.rs:851-852`). A row that fails for balance, block, or mode still burns `client_seq`. A later retry is `Duplicate` and charges 0. `tap_seq` remembers only after success (line 803). An offline sync after a top-up can record a free ride. `MAX_BATCH` is 37 in this tree. The live wasm hash predates `6618e7a`.

8. **Low.** `km` is stored on the tap event and is not an input to `charge_tap` (`contracts/fare_engine/src/lib.rs:369`). Bus and train are flat fares. Not an overflow. Amounts that are computed use `checked_mul` / `checked_add` and return `Overflow`.

9. **Low.** No reentrancy path found. `pay_trip` writes the trip key before `debit_for_taxi` and `settle_instant` (`contracts/taxi_tariff/src/lib.rs:346-353`). The SAC transfer does not call back into these contracts. A failed cross-contract call reverts the Soroban transaction.

10. **Low.** Front-running a taxi needs the driver's signature or a separate grant. `trip_hash` is `randomTripHash()` (`apps/web/src/passkey.ts:134`). A second granted driver can occupy a hash they have already seen and force `Replay`. That is grief, not theft.

11. **Low.** The contracts never read the SAC decimals. They assume 7 decimal stroops. `validate_cfg` checks signs and the discount, not the token (`contracts/fare_engine/src/lib.rs:270-274`). A wrong SAC set by the admin would price every fare off by powers of ten.

`cargo clippy` warnings (not a fund bug): `pay_trip` has 8 arguments (`contracts/taxi_tariff/src/lib.rs:316`), `needless_borrow` in `contracts/settlement/src/test.rs:98`, `match_like_matches_macro` at `contracts/fare_engine/src/lib.rs:338`, `needless_borrows_for_generic_args` at line 768, and constant `assert!` at `contracts/fare_engine/src/test.rs:490-491`.

## 4. Checks

Run on this machine on 29 Nov 2026. rustc `1.100.1`, pnpm `10.33.4`, Node `v22.23.4`. `pnpm install --frozen-lockfile` added 642 packages and exited 0. It ignored build scripts for `@reown/appkit`, `bufferutil`, `secp256k1`, and `utf-8-validate`.

`cargo fmt --all --check` exited 0 (silent). `cargo test --workspace` then exited 0:

```
fare_engine: ok. 33 passed; 0 failed; finished in 0.39s
settlement:  ok. 13 passed; 0 failed; finished in 0.15s
taxi_tariff: ok. 14 passed; 0 failed; finished in 0.06s
```

`cargo test` rewrote `test_snapshots/` and created untracked snapshot JSON. Those files were restored and are not part of the harness commit.

`cargo clippy --workspace --all-targets` exited 0 with the warnings in finding 11. The same command with `-- -D warnings` exited 101 on those warnings. Clippy is not in `pnpm check` or `.github/workflows/ci.yml`.

JavaScript, exit 0:

```
pnpm -r typecheck                         all four packages, tsc --noEmit
pnpm -r test                              clients 41, anchor 34, gateway 39, web 52
pnpm --dir apps/web exec eslint src       no findings
pnpm -r build                             vite built in 6.87s
```

Anchor tests printed `ExperimentalWarning: SQLite is an experimental feature`. The Vite build warned that `dist/assets/stellar-sdk-DOVIYDAg.js` is 828.17 kB (gzip 184.09 kB), over 500 kB. The warning does not fail the build.

`stellar contract build` was not run. The wasm size cap is CI-only. `pnpm check:e2e` was not run. It exits 1 by design (`package.json`).

## 5. Live demo

`curl` at 20:49 UTC on 29 Nov 2026.

`https://kwanpass-web-stellar-qns7.onrender.com/` returned HTTP 200, `content-type: text/html`, `last-modified: Sun, 29 Nov 2026 09:14:19 UTC`. The body is the Vite shell: title and description for KwanPass on Stellar Testnet. `og:url` and `og:image` point at `https://kwanpass-web-rpq9.onrender.com/`, which is not this host. The same tags are in `apps/web/index.html`.

`https://kwanpass-web-stellar-qns7.onrender.com/kwanpass.staging.json` returned HTTP 200 and the same contract ids, RPC, and gateway URL as `apps/web/public/kwanpass.staging.json`.

`https://kwanpass-gateway-qns7.onrender.com/api/health` returned HTTP 200:

```
{"ok":true,"relay":true,"bind":true,"issue":true,"opsEnrol":true,"sep24":true,"simSource":"GDC3G6GF5L5HPDGTYHYUHQR6MHYIWUZWBER42ZMOK7XK5II4SPR44ZWD"}
```

`opsEnrol: true` means an ops invite code is configured (`services/gateway/src/server.ts:245`). It does not mean validator self-enrol is open.

`GET /api/validators/status?address=GD2NU6QJXVPPODWKZBEWLNM4AFAD7DDKSXEOUYWCJVXLZLY4FQBVYSAX` returned `registered: false`, `enrolmentOpen: false`, `accountExists: null`. No enrol POST was sent.

This audit did not open the PWA in a browser, so console errors on the live origin were not observed.

## 6. Gaps versus a submission a judge can finish

- The live wasm is the 06:33 UTC build. Taxi ceilings, the six-day `TapSeen` window, and `MAX_BATCH` 37 are on `main` and not at the ids the demo calls.
- The driver page calls `pay_trip` and never `authorize_tap`, so a rider's card and a driver's passkey do not complete a taxi in the UI.
- Passkey-unsupported and gateway-missing banners exist. A cancelled passkey returns null. Other failures go through `explainError`, which often shows the raw message cut at 280 characters (`packages/kwanpass-clients/src/errors.ts:63-64`). There is no screen for "wallet extension is not installed" or "this wallet is on the wrong network". The kit is hardcoded to Testnet (`apps/web/src/wallet.ts:18`).
- Transaction hashes do link to Stellar Expert (`apps/web/src/pages/Shell.tsx` `TxLink`). The Network sheet links the contracts. The README's ride hashes are the v1 ids, not the canonical ids.
- `docs/architecture.md` now matches the taxi ceiling and the batch of 37. `README.md`, `docs/DECISIONS.md`, and `docs/SECURITY.md` still disagree with the code in the ways contract `03` lists. `docs/SECURITY.md` still says there is no upgrade entry point (`docs/architecture.md` upgrade section).
- `pnpm check:e2e` does not run Playwright. The scripts need Chrome, a passkey, and secrets, and they do not fail on console errors (`tests/README.md`).
- Open Graph URL points at a different Render service (`rpq9`).
- No browser console log was captured on the live origin.
