# Acceptance criteria

Wave 1 is done when the commands below succeed. Style is not the check.

## Must work

- [x] Bus and train taps charge the configured fare, apply the 50% train
      discount only inside the bus window, and never charge more than the
      remaining daily cap.
      Verify: `cargo test --workspace`
- [x] A taxi `quote` and `pay_trip` return the same stroop amount, the second
      `pay_trip` with the same `trip_hash` fails, and the driver can withdraw
      that share.
      Verify: `cargo test --workspace`
- [x] For odd fare amounts, operator + driver + union + platform equals the
      fare, and a split that does not sum to 10,000 bps is rejected.
      Verify: `cargo test --workspace`
- [x] `stellar contract build` produces `fare_engine.wasm`, `taxi_tariff.wasm`,
      and `settlement.wasm`, each under 128 KiB.
      Verify: `stellar contract build` then `wc -c target/wasm32v1-none/release/*.wasm`
- [x] Setup and demo scripts are valid bash and, when Testnet is reachable,
      print contract ids and transaction hashes.
      Verify: `bash -n scripts/*.sh`, then `scripts/testnet-setup.sh` and
      `scripts/testnet-demo.sh`

## Must not break

- [x] A blocked card, an unknown or inactive validator, a short balance, a
      non-admin config call, an unauthorized settle caller, and an unknown
      tariff each return a contract error.
      Verify: `cargo test --workspace`
- [x] `contracts/kwanpass` is unchanged. `web/` is unchanged.

## Demo proof

- [x] `docs/TESTNET.md` lists the KGHS SAC id, the three contract ids, explorer
      links, and the demo transaction hashes from a real Testnet run.
- [x] A reader with `README.md` can run the tests and the Testnet scripts.

## Out of scope

- Web app, MoMo, NFC, offline `tap_batch`, and any SikaTrail work.
