# Security

KwanPass on Testnet is a custodial fare ledger. A card is a number inside FareEngine, not a Stellar account. The KGHS tokens for every card sit in the FareEngine contract. Settlement holds the KGHS that has been charged and pays it out with `withdraw`. This note is the audit of that design for the 4–5 December 2026 pitch.

## Threat model

| Actor | Can do | Must not do |
|---|---|---|
| Commuter | Read a card balance and history. Start a sandbox top-up. | Move another card's KGHS. Set fares. |
| Validator | Sign `tap` and `tap_batch` for a registered device. Queue taps offline. | Charge a card without a signature. Invent the time of day. Replay a `client_seq`. |
| Driver | Sign `pay_trip` and withdraw their own pending balance. | Withdraw the operator, union, or platform balance. |
| Operator / admin | Set fares, the cap, the tariff, validators, and the split. Withdraw the operator balance. | Set a split whose weights sum to more than 10,000 bps. |
| Relayer (`services/api`) | Sign `top_up` after a valid webhook. Sign driver or operator `withdraw` on cash-out. | Credit a card twice for one `payment_ref`. Log a seed. |
| Stranger | Read public contract state and Testnet transactions. | Call an admin function, settle, or debit a card. |

The pool account is the relayer that pays `top_up`. Its secret stays in the server environment. The browser never receives a seed.

## On-chain

Checked against the source in `contracts/fare_engine`, `contracts/taxi_tariff`, and `contracts/settlement`.

- Every state-changing function checks the caller. Admin functions compare the signer with the stored admin. `tap` and `tap_batch` require the validator and an active registration. `top_up` requires the payer, who also supplies the KGHS. `pay_trip` requires the driver. `withdraw` requires the recipient. `debit_for_taxi` accepts only the linked taxi contract. `settle_instant` and `record_operator_accrual` accept only the linked FareEngine and TaxiTariff.
- Amounts use checked integer arithmetic. There is no floating point. `1 GHS = 10_000_000` stroops.
- A split is rejected only when the four weights sum to more than 10,000 bps. A lower total is accepted. Each leg is floored, and every leftover stroop is added to the operator leg, so the four legs still add up to the fare. The bus record sums to 9,250 and the unpaid 750 bps go to the operator.
- Time comes from `env.ledger().timestamp()` only. No function takes a timestamp. The cap day is `timestamp / 86400`. A bus-to-train discount uses that same clock. Offline taps are priced when `tap_batch` is included, not when the phone queued them.
- The daily cap applies to bus and train only. `debit_for_taxi` does not write `Spent`. A taxi is charged in full or not at all.
- A late `tap_batch` is priced on the ledger day it is included. One included day cannot charge a card more than `daily_cap`. Repeating a `client_seq` does not charge again. See `docs/DECISIONS.md`.
- `Bal`, `Spent`, and `TapSeen` are persistent. Each write extends the TTL, and a later read extends it again. Settlement `Pending` balances do the same. `LastBus` is temporary on purpose: if it expires, the discount does not apply.
- A repeated `client_seq` returns Duplicate and does not charge again. A repeated `trip_hash` is rejected by TaxiTariff and by `settle_instant`.
- `tap_batch` stops at 40 rows, before the Testnet footprint cap.

No contract change was required for the pitch deployment. The contracts have no upgrade entry point, so a wasm change would be a new deployment and would break the stored cross-contract addresses. The canonical ids in `docs/TESTNET.md` stay in place.

Two TTL details are accepted for this deployment:

- A split record and a trip-hash record extend their TTL when they are written. A later read that only rejects a replay does not extend the trip-hash TTL again. The write bump is 30 days, which covers the pitch.
- Instance storage (admin, config, linked contract addresses) is bumped for 7 days on every call, including reads such as `balance`, `quote`, and `pending`. Run `scripts/bump-ttl.sh` on 2 December 2026 so the 4–5 December pitch is inside that window.

## Off-chain

`services/api` is the only component that holds the relayer seed.

- Top-up, webhook, and cash-out bodies are checked with zod before any chain call. Amounts are integer stroops, with a ceiling of 10,000 KGHS. Cash-out phone numbers must be 10 digits. With `DEMO_MODE=1` the public host lowers that ceiling to 100 KGHS per top-up, 200 KGHS per card per UTC day, and 400 KGHS across all cards per UTC day. It also refuses a top-up that would leave the pool account below `DEMO_POOL_RESERVE_GHS`. The day counters live in the API's SQLite file. A free host that wipes local disk on sleep resets those counters. The pool reserve is read from Testnet and survives a restart.
- `POST /api/topup/initiate`, `POST /api/cashout`, and `POST /api/webhooks/payment` use HMAC-SHA256 over `timestamp.body`. The comparison is `timingSafeEqual` on equal-length buffers. A timestamp more than five minutes off is rejected. The browser does not hold the key. The demo signer adds `X-KwanPass-Timestamp` and `X-KwanPass-Signature` before it forwards top-up and cash-out.
- `payment_ref` is claimed once. A second webhook returns 200 and does not call `top_up`. A decline applies only while the payment is still pending, so it cannot mark a payment failed after credit has started.
- `POST /api/topup/initiate` and `POST /api/cashout` also require an `Idempotency-Key`. The same key and the same body return the stored response and do not create a second payment or call `withdraw` again. A different body with that key is 409. The signer forwards the key the browser sends.
- Posts are limited per client address (60 per minute by default, 20 on the public API). The demo signer adds its own limit (30 per minute) while `DEMO_MODE=1`. The limit is in memory and resets when the process restarts. Behind a reverse proxy the address is the right-most value of `X-Forwarded-For`, the hop the edge appended. A client-supplied value to the left of that hop does not change the key.
- JSON responses from the API and the signer send `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and a CSP of `default-src 'none'`. The sandbox checkout page is the exception: it is framed by the web app, so its CSP `frame-ancestors` lists `APP_ORIGINS` and it does not send `DENY`. The static site sets the same header names in `render.yaml`, with a CSP that allows the page, Google Fonts, the service worker, and Testnet RPC and Horizon.
- Logs drop fields whose names look like secrets, and they strip Stellar seeds from values. Cash-out logs the last four digits of the phone number. Responses that echo a chain error pass through the same redaction.
- CORS echoes `Access-Control-Allow-Origin` only for origins in `APP_ORIGINS`. Locally that is the Vite app on port 5173 and the preview on port 4173. On Render, `APP_ORIGINS` is the public hostname of `kwanpass-web`. A bare hostname is accepted as `https://` that host. There is no `*` origin. Local `pnpm dev` still proxies `/api` so the page and the API share an origin. The static site calls `VITE_API_URL` and `VITE_SIGNER_URL` directly.

The demo signer in `apps/web/server` is separate. It signs validator taps and driver trips for the public pitch. It answers `/api/demo/ready` without returning key material. Direct `POST /api/demo/top-up` stays off unless `ALLOW_DEMO_TOPUP=1`, and demo mode still rejects an amount over the cap. The Demo Control drawer tops up through the same signed webhook path as the MoMo sandbox. On a public host the signer and the API read secrets from the process environment only. `DEMO_MODE=1` refuses to start unless the passphrase and the RPC URL are Stellar Testnet.

Admin routes on the signer are `POST /api/demo/set-cfg`, `set-tariff`, `set-split`, `register-validator`, `block`, `withdraw`, and `withdraw-operator`. They run only when `ADMIN_TOKEN` is set and the request sends the same value in the `X-Admin-Token` header. The compare is `timingSafeEqual` on SHA-256 digests, so a short or missing header still takes the same path. If `ADMIN_TOKEN` is unset the routes answer 403 and do not touch the chain. CORS does not replace that check: a request with no `Origin`, including curl, is still refused. The public web app does not send the token and does not show those actions. A connected admin wallet can still sign the same calls from the browser with its own key.

`POST /api/demo/tap`, `tap-batch`, and `pay-trip` stay open for the pitch. They accept only card numbers from `DEMO_CARD_START` through `DEMO_CARD_END` (1001–1040 when unset). A card outside that range is 403. While `DEMO_MODE=1` every POST on the signer is limited per address (`DEMO_RATE_LIMIT_PER_MINUTE`, 30 by default). The limit is in memory and resets when the process restarts.

## Custodial model

Loading a card is stored value. FareEngine's internal balance is the spendable record. The SAC tokens move from the payer to FareEngine on `top_up`, from FareEngine to Settlement on a tap or taxi debit, and from Settlement to the payee on `withdraw`. A blocked card can still receive a top-up. It cannot tap or pay a taxi until an admin clears the block.

Losing the relayer or admin keys on Testnet means losing control of that deployment. The KGHS there is not cedi.

## Testnet shortcuts and the mainnet path

This deployment is Testnet only.

- Demo identities sign for the commuter, validator, driver, and operator. A mainnet rider does not hand a seed to the page. The relayer key stays at the licensed institution.
- The checkout is a sandbox labelled SANDBOX / TEST. It does not move MTN MoMo or a bank card. SDF's public Testnet anchor does not custody KGHS.
- Cash-out submits `withdraw` and then writes a sandbox receipt. It does not pay a real MoMo wallet.
- The validator's offline switch is a demo of a dead network. The phone still prices taps from the last ledger snapshot.

Mainnet, under the Payment Systems and Services Act, 2019 (Act 987):

- A licensed bank or EMI custodies the cedi float that backs KGHS. KwanPass does not hold customer cedis.
- The contracts are audited before they hold value, and the admin for fares and blocks sits with that institution.
- MoMo and card top-up go through a licensed anchor (SEP-24). The anchor notifies this API with the same HMAC webhook. The relayer then calls `FareEngine::top_up`.
- Cash-out is the reverse: `withdraw` moves KGHS to the driver or operator account, and the EMI pays the matching cedis to their MoMo wallet.
- Validators on the vehicle read a card over NFC. The web QR flow is the stand-in for that reader.
