# Contract rules

Applies to `contracts/fare_engine`, `contracts/taxi_tariff`, and `contracts/settlement`. `contracts/kwanpass` is excluded in the root `Cargo.toml`. Do not add it back to the workspace.

## Auth

Every state-changing entry point names the signer and calls `require_auth` before it writes. Admin entry points go through `require_admin`, which checks the signature and the stored admin address. A cross-contract caller is an `Address` that `require_auth`s and matches the stored contract id (`debit_for_taxi` checks `DataKey::Taxi`; `require_settler` checks FareEngine or TaxiTariff).

Do not add an entry point that moves KGHS, binds a card, registers a validator, or replaces wasm without that check. A read may stay open.

`tap_seq` and `tap_batch` authorize the validator, not the card holder. A card id is a bearer value. Do not treat a new tap path as safe because the UI scanned a QR.

`owner_withdraw` returns `CardBlocked` on a blocked card. The owner stores one recovery address with `owner_set_recovery` while the card is open. That call is the owner, and it returns `CardBlocked` after the block. `ops_refund` is ops or admin, takes no destination, and pays the stored address once. A missing address is `NotRegistered`. A second call is `InvalidAmount`. See `docs/AUDIT.md`.

## Amounts

KGHS has 7 decimals. `1 GHS = 10_000_000` stroops. Fares, balances, and splits are `i128` stroops. Use `checked_add`, `checked_sub`, `checked_mul`, and `checked_div`. Do not cast through `f64`. A new fare error should reuse an existing code unless `packages/kwanpass-clients/src/errors.ts` is in the same unit. Taxi code 4 is `InvalidAmount` for both a non-positive fare and a trip over the ceiling.

Taxi ceilings match the relay: 200_000 metres and 7_200 wait seconds. Bus and train cap logic lives in `charge_tap`. The tap that crosses the cap charges the remainder. The next bus or train tap that UTC day charges 0. Taxi does not spend the cap.

## Storage and TTL

| Tier | Where | Lifetime in this repo |
|---|---|---|
| Instance | admin, cfg, SAC, contract addresses | 7 ledger-days (`INSTANCE_BUMP`). Bump on the call. A simulation does not persist the bump. |
| Persistent | balances, splits, owners, tariffs, `PayRef`, trip hashes | 30 ledger-days. Bump when you write. A read of `PayRef` and of `Split` does not bump today. |
| Temporary | new `TapSeen`, `LastBus` | `TapSeen` is `REPLAY_LEDGERS` (6 ledger-days) and a read does not extend it. `LastBus` is one ledger-day. |

`DAY_IN_LEDGERS` is 17_280, which assumes a 5-second ledger. `MAX_BATCH` is 37 because each new row also reads a legacy persistent `TapSeen`. Do not raise it until that fallback is gone and a test shows the footprint stays at or under 400.

`cargo test` rewrites `test_snapshots/`. The tests do not compare those files. Restore them with `git checkout -- contracts` and delete untracked snapshot JSON. Do not commit them unless the unit's point is the snapshot.

## Upgrade and deploy

`upgrade` is admin-only on all three contracts. There is no timelock. Do not add one unless the owner asks. Do not change a deployed contract id. Do not redeploy, and do not merge into `feat/render-deploy`, unless the contract you are on says the lead has gated that step. Testnet only.

## Tests

Write the failing `cargo test` first. Name it for the rule (`pay_trip_rejects_metres_or_wait_above_the_relay_cap`, not `test_1`). `pnpm check` runs `cargo fmt --all --check` and `cargo test --workspace`. Clippy is not in `pnpm check`. The wasm size cap is the contracts job in CI: `stellar contract build`, 128 KiB.
