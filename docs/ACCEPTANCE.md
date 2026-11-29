> **Stale.** stale, see docs/HANDOFF.md and README.md; rewrite tracked in docs/contracts/03-docs-truth.md.

# Acceptance criteria

Waves 1 through 5b are done. Style is not the check. The canonical contracts are the ones in `docs/TESTNET.md`.

| Contract | Id |
|---|---|
| KGHS SAC | `CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ` |
| Settlement | `CB27OP6W6GN2L55PGH3BUUKHP3XBXNR5Q6JAHJ5XTUQM236PMVYGWVF3` |
| FareEngine | `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW` |
| TaxiTariff | `CDYQDFHXYSX5RJXE4OFBCEE6U4R6PPJSCQNO74DDDXKUHEDDUHCUH5N2` |

Network passphrase `Test SDF Network ; September 2015`. RPC `https://soroban-testnet.stellar.org`.

`cargo test --workspace` on the v1 tree: fare_engine 20 passed, settlement 10 passed, taxi_tariff 7 passed (37). The v2 contracts have 47 (29 + 11 + 7); re-run `cargo test --workspace` for today's count.

`pnpm -r test`: run it for today's count. The `services/api` package no longer exists; its waves below describe the v1 payment API and are historical (the gateway and anchor suites replaced them).

Wasm sizes from the canonical `stellar contract build`, recorded in `docs/TESTNET.md`: `fare_engine.wasm` 14,256 bytes, `settlement.wasm` 8,474 bytes, `taxi_tariff.wasm` 8,091 bytes. Each is under 128 KiB.

## Wave 1 — contracts

- [x] Bus and train taps charge the configured fare, apply the 50% train
      discount only inside the bus window, and never charge more than the
      remaining daily cap.
      Verify: `cargo test --workspace`
- [x] A taxi `quote` and `pay_trip` return the same stroop amount, the second
      `pay_trip` with the same `trip_hash` fails, and the driver can withdraw
      that share. A taxi does not reduce the daily cap.
      Verify: `cargo test --workspace`
- [x] For odd fare amounts, operator + driver + union + platform equals the
      fare. A bus/train split stored as 9,000 / 0 / 100 / 150 is accepted, and
      Settlement pays the unpaid basis points plus any division dust to the
      operator. A split above 10,000 bps is rejected.
      Verify: `cargo test --workspace`
- [x] `stellar contract build` produces `fare_engine.wasm`, `taxi_tariff.wasm`,
      and `settlement.wasm`, each under 128 KiB.
      Verify: sizes in `docs/TESTNET.md`
- [x] Setup and demo scripts are valid bash and, when Testnet is reachable,
      print contract ids and transaction hashes. `scripts/testnet-demo.sh`
      checks the bus, discounted train, and taxi amounts and exits non-zero
      on a mismatch.
      Verify: `bash -n scripts/*.sh`, then the scripts against Testnet

## Wave 2 — web

- [x] `apps/web` serves `/`, `/commuter`, `/validator`, `/driver`, and `/ops`.
      The browser reads public contract ids from `kwanpass.config.json` and
      never receives a signing seed.
      Verify: `pnpm -r typecheck` and `pnpm --dir apps/web build`

## Wave 3 — offline taps and ops

- [x] A validator can queue taps and submit them with `tap_batch`. A repeated
      `client_seq` does not charge again. One included ledger day cannot
      charge more than the daily cap. Ops reads fares, the split, and the
      event feed from Testnet.
      Verify: `cargo test --workspace` (`late_sync_cannot_settle_more_than_one_days_cap`,
      `duplicate_client_seq_never_double_charges`) and `pnpm --dir apps/web test`

## Wave 4 — top-up and cash-out

- [x] A sandbox MoMo or test-card approval signs `POST /api/webhooks/payment`.
      A valid signature credits the card once. A replay returns 200 and does
      not call `top_up` again. A bad signature returns 401. Cash-out calls
      `Settlement::withdraw` and writes a sandbox receipt.
      Verify: (v1, removed) `pnpm --dir services/api test`

## Wave 5 and 5b — pitch and reviewer fixes

- [x] `POST /api/topup/initiate` and `POST /api/cashout` require the same HMAC
      and five-minute window as the webhook. The demo signer adds the headers.
      The browser does not hold the key.
      Verify: (v1, removed) `pnpm --dir services/api test` and `pnpm --dir apps/web test`
- [x] The legacy `web/` Next.js app is removed. `contracts/kwanpass` is unchanged
      and stays out of the Cargo workspace.
- [x] `docs/TESTNET.md` lists the canonical ids, explorer links, the redeploy
      hashes, and the card 1001 and card 9404 rehearsal hashes.

## Public demo

- [x] `render.yaml` publishes `apps/web` as a static site at base `/`, rewrites
      `/*` to `/index.html`, and takes the API and signer hosts from the other
      two services. `APP_ORIGINS` on those services is the web host. A bare
      hostname is called and allowed as `https://` that host.
      Verify: `pnpm --dir apps/web test` and (v1, removed) `pnpm --dir services/api test`
- [x] `DEMO_MODE=1` rejects a top-up above 100 KGHS, a card that has already
      used its daily demo allowance, a day that has used the global allowance,
      and a top-up that would cross the pool reserve. Health reports
      `network: testnet`. The app shows a Stellar Testnet banner.
      Verify: (v1, removed) `pnpm --dir services/api test` and `pnpm --dir apps/web test`
- [x] The live site is https://kwanpass-web-rpq9.onrender.com . The repository
      stays private.

## Must not break

- [x] A blocked card, an unknown or inactive validator, a short balance, a
      non-admin config call, an unauthorized settle caller, and an unknown
      tariff each return a contract error.
      Verify: `cargo test --workspace`

## Out of scope

NFC validators, a live MTN MoMo transfer, a licensed SEP-24 anchor that
custodies KGHS, and mainnet. The public checkout stays the labelled sandbox.
