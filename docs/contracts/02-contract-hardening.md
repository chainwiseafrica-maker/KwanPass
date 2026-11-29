status: todo

# 02 — Contract hardening

## goal

A direct RPC caller cannot inflate a taxi fare. Replay keys cannot grow a validator's storage without a bound. `upgrade` has a written pilot rule. Gateway 502 responses do not return the upstream error text.

## output

One pull request into `main`. One commit per unit below. `pnpm check` green. `PROGRESS.md` updated.

## scope

`contracts/taxi_tariff`, `contracts/fare_engine`, `contracts/settlement` (tests, and the production function only for the unit you are doing), `services/gateway/src/server.ts` and `services/gateway/src/gateway.test.ts`, `PROGRESS.md`, and a short note in `docs/architecture.md` if the upgrade rule changes. Regenerate nothing else.

## never

Do not change a deployed contract id. Do not redeploy. An on-chain bound does nothing to the contracts already at the README ids until a later redeploy, which is not this unit. Do not log or return a secret. Do not touch mainnet.

## done_when

1. On-chain taxi bounds. The relay already rejects `pay_trip` above 200,000 metres or 7,200 wait seconds (`services/gateway/src/policy.ts`). `load_fare` in `contracts/taxi_tariff/src/lib.rs` does not. Add `pay_trip_rejects_metres_or_wait_above_the_relay_cap` in `contracts/taxi_tariff`. It calls `quote` or `pay_trip` with `metres = 200_001` and with `wait_secs = 7_201`. Today `quote_matches_the_shared_fare` shows `quote` accepts 1,500 metres and returns a fare, and `load_fare` has no ceiling, so this test fails on `main`. After the change the call is a contract error and the card balance is unchanged. Use the same ceilings as the relay unless `PROGRESS.md` records a tighter number and the date.

2. Replay storage. `TapSeen` and `PayRef` are persistent, and a read extends the TTL (`contracts/fare_engine/src/lib.rs`, `remember` / `tap_was_seen` / `top_up_ref`). A validator can create a new key per tap forever. Pick one bound and test it: temporary storage that a read does not extend, or a ledger timestamp stored on the key so that after the window the same `client_seq` is not a duplicate and the old entry is not required. Test name: `tap_seen_does_not_live_forever`. Write it first against today's persistent entry. It fails while the key is still persistent and extended on read. It passes when a ledger advanced past the window no longer treats that `client_seq` as seen, and a duplicate inside the window still does not charge (`duplicate_client_seq_never_double_charges` stays green). Apply the same rule to `PayRef`, with `pay_ref_does_not_live_forever`: inside the window a repeated ref credits once; past the window the entry does not have to be kept. State the window in `PROGRESS.md` Decisions with the date.

3. Upgrade. All three contracts implement `upgrade` as admin-only (`require_admin`, then `update_current_contract`). Only FareEngine tests it (`upgrade_is_admin_only`). There is no timelock. Default for the pilot, which an agent may take without the owner: document admin-only, and add `upgrade_is_admin_only` to `contracts/taxi_tariff` and `contracts/settlement`. Prove the sensor can go red by running one of those tests with `require_admin` temporarily skipped, pasting the failure, then restoring the guard and pasting the pass. A timelock or a two-step upgrade is a different design: do not start it unless the owner picks it. If they do, the test `upgrade_from_a_single_call_is_rejected` fails on today's one-call `upgrade` and passes when a single call no longer replaces the wasm. Record the choice in `PROGRESS.md`.

4. Gateway errors. `services/gateway/src/server.ts` redacts an `S…` seed in the log line and then sends `message.slice(0, 300)` in the 502 body. Add `upstream_errors_are_not_echoed` in `services/gateway/src/gateway.test.ts`. Force an upstream `Error` whose message is `secret-upstream-detail SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`. The test expects HTTP 502, `error: "UPSTREAM"`, and a body that contains neither `secret-upstream-detail` nor the seed. It fails on `main`. It passes when the response message is a fixed string. The log may keep a redacted message. The response may not.

## sensors

`cargo test --workspace` for units 1–3. `pnpm --dir services/gateway test` for unit 4. Then `pnpm check`.

## status

todo
