# KwanPass: 4-day build plan to Dec 1 (Stellar Buildathon 2026, Ghana)

Written 28 Nov 2026, 00:20 Africa/Accra (GMT). Owner: dr-winner. Working copy: `/workspace/kwanpass`, branch `feat/v2-real-stack`, which is local and has **not** been pushed.

Inputs: the existing repo `dr-winner/KwanPass` (fork of `chainwiseafrica-maker/KwanPass`, `main` at `8303419`), the live site https://kwanpass-web-rpq9.onrender.com, the repo's own `docs/AUDIT-2026-11.md`, and Maxwell Afriyie Sarfo's *Build Guide: SikaTrail & KwanPass on Stellar* (Parts 1–2, 4, 5).

Directive: everything should actually work on Stellar Testnet, with nothing faked. When something can only run in a provider sandbox (MTN MoMo, Paystack test mode) or needs a licence (moving real cedis), this plan says so plainly.

---

## 0. TL;DR

* **We are extending a working product, not starting from zero.** FareEngine, TaxiTariff and Settlement are deployed on Testnet with 38 passing tests. The PWA has commuter, validator, driver and ops screens. The API has HMAC-signed top-ups. Bus taps, discounted train taps, taxi taps, offline `tap_batch` and replay protection all settle for real (tx hashes are in the README).
* **What's missing is the realness around the contracts.** There are no rider accounts or wallets. There's no NFC. Top-ups go through a home-made "sandbox" page rather than a real PSP sandbox or anchor. No relayer is used: a public demo signer holds all the keys. Cash agents don't exist yet, and none of the contracts can be upgraded.
* **What's done tonight:** contracts v2 (upgrade path, idempotent `top_up_ref`, card ownership with self-service block and withdraw, `tap_seq` with retry protection, audit fix #9). Tests went from 38 to 45 and all pass. I built the WASM with stellar-cli 30.0.1, deployed a **staging v2 set to Testnet**, and ran every new function on-chain, including a live `upgrade`. Details are in `docs/STAGING-V2.md`.
* **Four-day plan:** four parallel workstreams (Contracts/chain, Payments/anchor, Field apps NFC, Commuter wallet + ops + pitch). Submit by **Tue 1 Dec, 15:00 GMT**. Hard cut-lines are in §5.

---

## 1. Gap analysis (existing repo vs. the guide's KwanPass scope vs. "all real")

### 1.1 What exists and is real (verified)

| Area | State | Evidence |
|---|---|---|
| KGHS test asset + SAC | Real | SAC `CBCEJI4R…NQVJ`, 7 decimals |
| FareEngine (guide Step 18) | Real on Testnet | `CCRSTOED…STAZW`: pool, 20 GHS daily cap (bus/train only), 50% bus→train discount within 60 min, `tap`, `tap_batch` (max 40), `TapSeen` replay guard, block list |
| TaxiTariff (Step 19) | Real | `CDYQDFHX…H5N2`: versioned tariff, `quote`, `pay_trip`, `trip_hash` replay guard |
| Settlement (Step 20) | Real | `CB27OP6W…WVF3`: bps splits, instant taxi credit, operator accrual, `withdraw` |
| Contract tests | 38 pass (fare 20, settlement 11, taxi 7) | re-run on the box tonight |
| TS bindings (Step 7) | Generated | `packages/kwanpass-clients/generated/*` |
| PWA: commuter / validator / driver / ops (Steps 22–24) | Real UI, reads chain | Vite + React 19, routes `/commuter /validator /driver /ops`, offline outbox in IndexedDB |
| Top-up API (Step 21) | Partial | `services/api`: HMAC webhooks, idempotency keys, SQLite ledger. **The "MoMo/card" step is its own `/sandbox` page, not a PSP**, which then calls the real `top_up` |
| SEP-24 client | Code exists, switched off | `services/api/src/sep24.ts`; live health reports `sep24:false` |
| Hosting | Render (web, API, signer) | `render.yaml` |
| Security posture | Good basics | CSP, HSTS, CORS allow-list, admin routes return 403, no keys in the bundle (verified, see §1.4) |

### 1.2 Missing or not real yet (by guide step)

| Guide step | Gap | Plan |
|---|---|---|
| 5 Fee sponsorship / relayer | **None.** Every write is signed by the public demo signer (`kwanpass-signer`), which holds the pool, validator, driver, operator and admin keys | OpenZeppelin **Channels** (testnet key, no signup) behind a same-origin `/api/relay` proxy. Devices sign only their auth entries |
| 6 Wallets | No rider wallet or account. The "card" is `localStorage` key `kwanpass-demo-card`. Stellar Wallets Kit is installed but only used on ops | **Smart Account Kit** passkey wallet for commuters and drivers. Card bound on-chain to the wallet (`bind_card`, new). Freighter through Wallets Kit for operator and admin |
| 8 Local anchor | Not running | **Anchor Platform quick-run** (Docker: platform, Kafka, Postgres) with **our own business server** that calls **Paystack test mode** (GHS MoMo + card) and **MTN MoMo sandbox**. Issues KGHS through SEP-24 |
| 17.2 Muxed IDs per card | Not used. Balances are per-card in FareEngine (fine) | Keep. Use the card ID as the anchor deposit **memo** to the pool account. Muxed ids aren't needed |
| 17.3 Self-custody | Missing | v2 `bind_card` / `owner_withdraw` / `owner_block_card` (**done**) |
| 21 Card top-up | Home-made sandbox page | Paystack test mode (cards `4084…`, MoMo `0551234987`) with signature-checked webhook, then `top_up_ref` |
| 21 Cash at agents | Missing | Agent role: an agent wallet holds a KGHS float and calls `top_up_ref(agent, card, amt, ref)` signed by its own passkey. The contract already supports any payer |
| 21 Visitor USDC | Missing | Testnet DEX offer TUSDC/KGHS + `pathPaymentStrictReceive` into the pool, then `top_up_ref` |
| 22 Validator NFC | **No NFC.** QR fallback only. Camera was blocked by Permissions-Policy (now fixed live: `camera=(self)`) | **Web NFC (`NDEFReader`) in the existing PWA on Android Chrome**, NTAG215/424 stickers. Per-device validator key. `tap_seq` online, `tap_batch` offline |
| 23 Driver meter | GPS + haversine exist. Audit P1: a wall-clock waiting timer double-bills | Remove the 1-second timer. Driver signs `pay_trip` with their **own** key or passkey, through the relayer |
| 24 Commuter app | Exists, but there's no sign-in or card ownership | Passkey sign-in, card list, block lost card (on-chain, self-service), top-up via anchor / Paystack / agent locator |
| 24 Ops dashboard | Exists. "Today" is really about 8 h of events (audit P1 #5) | Small event indexer (RPC `getEvents` → SQLite) so ops totals cover the UTC day |
| 27 Upgrade path | **Missing in all three contracts**, so every fix needs a redeploy and relink | v2 `upgrade(admin, wasm_hash)` in all three (**done, proven on Testnet**) |

### 1.3 Bugs and inconsistencies found in the code

1. **Live cash-out calls a function the live contract doesn't have (to verify by a live run).** `packages/kwanpass-clients/src/chain.ts` calls `settlement.withdraw_amount` (commit `2f64773`). The canonical Settlement on Testnet exposes only `withdraw` (checked with `stellar contract info interface`). Cash-out is admin-locked on the public site, so the impact is low, but it fails as soon as it's used. Fix: deploy v2 (which includes `withdraw_amount`) as the new canonical set.
2. **SDK pin.** `soroban-sdk = "=30.0.0-rc.1"`, but **30.0.0 stable** shipped on 24 Nov 2026. Bump it and re-run the tests (there's one cargo-resolution note in the root `Cargo.toml`).
3. Audit P0 #1 (public cash-out) was **fixed** in `09ca79d` with an admin token. The remaining P1/P2 items from `docs/AUDIT-2026-11.md` (#3 waiting-time double-bill, #5 "today" window, #6 React key, #10 the outbox must re-queue failed rows under a new seq, #11 sandbox postMessage) go into the Day 1–2 fix list.
4. Single `tap` has no idempotency key, so a lost response followed by a retry charges twice. **Fixed in v2 with `tap_seq`** (the old `tap` is kept so existing callers still work).
5. `discount_bps = 10000` panics an entire `tap_batch` (audit #9). **Fixed in v2** (`validate_cfg` rejects ≥ 10000).
6. Top-up idempotency lives only in the API's SQLite, which gets wiped when Render spins down. **Fixed on-chain in v2** with `top_up_ref(payment_ref)`.

### 1.4 Security review of the live deployment (passive only, no forms submitted)

* **No secrets in the static bundle.** I scanned the whole JS bundle and all 17 chunks for Stellar secret seeds (`S…`), PSP keys, Google keys and JWTs, and found none. The bundle contains public contract ids and public G-addresses (admin, issuer, pool, validator, operator, driver, union, platform). That's fine. `kwanpass.config.json` is public by design.
* Headers are good: CSP with `script-src 'self'` and `connect-src` limited to onrender, Soroban RPC and Horizon; HSTS preload; `frame-ancestors 'self'`; nosniff. Permissions-Policy now allows `camera=(self)` and `geolocation=(self)`.
* **Main design risk: the public demo signer.** It signs taps and taxi trips for cards 1001–1040 for anyone on the internet, and it holds every role key. That's acceptable for a supervised rehearsal and nothing more. It has to go for the "all real" claim: devices sign with their own keys and the relayer pays fees.
* `/api/demo/*` rate limits and the top-up counters are in memory or SQLite, so they reset on Render restarts (audit #12). The on-chain `top_up_ref` makes double-credit impossible regardless.
* The canonical WASM isn't source-verified on Stellar Expert. Do this for the v2 deploy (judges notice).

### 1.5 Where the guide is outdated or weak (vs. current Stellar docs, checked 28 Nov 2026)

| Guide says | Current reality | Action |
|---|---|---|
| "passkey-kit is now the legacy precursor" of Smart Account Kit | Stellar docs: **siblings, both maintained**, different auth models. Smart Account Kit (OZ smart accounts, policies, spending limits) is the one used in the official guestbook tutorial. Both are **unaudited** | Use **Smart Account Kit** (spending-limit policy fits a transit wallet). Say "unaudited" on the testnet banner |
| `stellar contract bindings typescript` | Deprecated in CLI 30 ("use the JavaScript Stellar SDK instead") | Fine for now (bindings already generated). Move to the JS SDK generator after Dec 1 |
| `env.events().publish(...)` | SDK 30 uses `#[contractevent]` structs (the repo already does) | none |
| `update_current_contract_wasm` (Step 27) | Deprecated in SDK 30; use `update_current_contract(ContractExecutable::Wasm(h))` | Done that way in v2 |
| Pool account + muxed id per card (17.2) | Fine for classic payments. Balances are tracked in FareEngine anyway | Use memo or muxed only for **anchor deposits into the pool** |
| FareEngine sketch: validator-supplied `ts`, `ts - last` (underflow), no replay key, `top_up` "called by backend" without idempotency | The repo already moved to ledger time, checked math and `client_seq`. v2 adds `top_up_ref` and `tap_seq` | Keep the repo's version, not the guide's sketch |
| Train fare = `train_per_km * km` from the validator | Trusting a validator-reported km lets a validator overcharge. Accra–Tema is a flat GH₵5–7 (GRCL) | Keep the flat train fare (as in the repo). Station-pair fares are post-Dec-1 work |
| Settlement batches buses every few minutes | Contradicts the "instant settlement" pitch, and Soroban fees are tiny | Keep the repo's model: per-tap transfer to Settlement plus accrual, taxis paid instantly |
| React Native apps (Steps 22–24) | A rewrite in 4 days isn't realistic. The repo is a PWA | **Web NFC in the PWA (Android Chrome 89+)**. It's real NFC hardware on real phones. iPhone riders use the QR or virtual card. RN is a post-buildathon port |
| `pay_trip`: driver device reports metres | Driver can inflate the meter | Contract `max_fare` ceiling (add in v2.1), rider's tap = consent, the quote is shown before the tap, `trip_hash` stored, GPS trace hash kept off-chain for disputes |
| Card UID as identity | MIFARE/NTAG UIDs can be cloned | Demo: NTAG215 with an NDEF record (card id + HMAC). Pilot: **NTAG 424 DNA SUN** (AES-CMAC per tap, verified by the validator/backend) |
| "Regulation: not needed" on testnet | True for testnet. For the pitch: VASP Act 2025 (Act 1154) is in force; BoG FAQ says prices and wages can't be set in virtual assets | Keep fares **priced in GHS** and KGHS as a 1:1 e-money token from a licensed EMI/bank. See §8 |

---

## 2. Architecture (unchanged names, consistent with the guide)

```
 Commuter PWA (passkey Smart Account C…)        Validator PWA (Android, Web NFC, device key G…)
   │ bind/block/withdraw (owner auth)              │ tap_seq (online) / tap_batch (offline queue)
   │                                               │
   └──────────────► /api/relay ◄───────────────────┘      Driver PWA (passkey or device key)
                    (same-origin proxy, holds         ──► pay_trip (driver auth)
                     Channels API key)
                         │ {func, auth}
                         ▼
              OpenZeppelin Channels (testnet) ──► Soroban RPC
                                                    │
     ┌──────────────── FareEngine ──────────────────┤
     │ card balances (pool), caps, discount,        │
     │ TapSeen, PayRef, Owner, Blocked              │
     │      │ record_operator_accrual / transfer    │
     │      ▼                                       │
     │  Settlement (bps splits, pending, withdraw)  │
     │      ▲ settle_instant                        │
     └── TaxiTariff (quote, pay_trip, trip_hash) ───┘
                         ▲
 Top-up rails (all end in FareEngine.top_up_ref, idempotent on payment_ref):
  • SEP-24 deposit: Anchor Platform (local Docker) + KwanPass business server
        ├─ Paystack test mode: GHS MoMo (0551234987) & cards
        └─ MTN MoMo sandbox Collections (EUR-only sandbox)
     anchor sends KGHS to POOL with memo=card → API watcher → top_up_ref(pool, card, amt, sha256(anchor_tx_id))
  • Linked card (direct): Paystack charge → webhook (x-paystack-signature) → top_up_ref
  • Cash agent: agent's own wallet (KGHS float) → top_up_ref(agent, card, amt, receipt)
  • Visitor USDC: path payment TUSDC→KGHS on testnet DEX → top_up_ref
 Cash-out: Settlement.withdraw_amount (driver/operator auth) → SEP-24 withdraw at the anchor → Paystack transfer / MoMo disbursement (sandbox)
 Ops dashboard: event indexer (RPC getEvents → SQLite) → live taps, revenue by route, splits
```

**Card ↔ account mapping (no keys on the card).** The NFC card stores only an NDEF record `kp1:<card_id>:<hmac>`, or a SUN URL for NTAG 424 DNA. The card id is a u64 on-chain key. Balances live in FareEngine, and the KGHS backing sits in the FareEngine contract itself (custodial pool). Riders who sign up get a passkey smart wallet, and the admin binds `card → wallet`. The wallet can then block the card and withdraw the balance with no server involved. Riders who only have a card stay custodial (the guide's model).

*Trade-off:* custodial means fast offline-capable taps and no per-rider XLM, but operator trust and licensing are needed (§8). Self-custody means user control and recoverable balances, but taps still can't need a rider signature (a card can't sign), so tap authority remains with registered validators. Validators are constrained by the daily cap, the per-card block list, active/inactive validator status, and their own on-chain key (revocable).

**Replay and offline.** Online taps use `tap_seq(client_seq)`, and a retry returns Duplicate. Offline taps queue in IndexedDB with a monotonic `client_seq` per device and sync in a `tap_batch` (≤ 40). They're priced at inclusion time (ledger time), which is the repo's documented decision. A late sync can't exceed one day's cap. Rows that fail softly (low balance or cap reached) must be **re-queued under a new seq** (audit #10).

---

## 3. What's real vs. sandbox vs. not possible without a licence

| Component | Status for Dec 1 | Notes |
|---|---|---|
| Contracts (FareEngine, TaxiTariff, Settlement) + KGHS SAC | **Real, Testnet** | v2 staging live, canonical v2 redeploy on Day 1 |
| Fees paid by relayer (OZ Channels testnet) | **Real** | free testnet API key, no signup (`channels.openzeppelin.com/testnet/gen`); fair-use limit per 24 h |
| Passkey smart wallets (Smart Account Kit) | **Real, Testnet** | WebAuthn on real phones; unaudited SDK, so keep small balances |
| Anchor (Anchor Platform, SEP-1/10/24) | **Real software, Testnet** | quick-run is "TESTNET only, not production" per SDF docs |
| Paystack MoMo + card | **Real provider sandbox (test mode)** | real API, real webhooks, no real money moves. Needs a Paystack account (verify that test keys are available before business activation at signup) |
| MTN MoMo Collections/Disbursements | **Real provider sandbox** | signup at momodeveloper.mtn.com, subscribe to products; **sandbox currency is EUR only**, test MSISDNs (e.g. 46733123450 fail, others success) |
| NFC taps | **Real hardware** | Android + Chrome, NTAG215/424 stickers (buy in Accra or use any NDEF-writable tag) |
| Cash agents | **Real on-chain flow** | physical cash handling is outside the system; the agent's float is real testnet KGHS |
| Real cedis in or out | **Not possible** without a licensed EMI/bank or PSP and a licensed anchor | we say that on stage; SeevCash (Stellar anchor, GHS↔USDC via MoMo, SEP-6/24/31) is a candidate partner (to verify) |

---

## 4. Workstreams and owners (up to 4 people)

* **W1 Chain (Rust):** contracts v2, canonical redeploy, bindings, TTL bumps, source verification, indexer.
* **W2 Payments (backend):** Anchor Platform + business server, Paystack, MTN sandbox, watcher, agent float, USDC path.
* **W3 Field apps (frontend/mobile):** validator Web NFC + device keys + relayer signing, driver meter fixes, card writing.
* **W4 Rider + Ops + Pitch:** passkey wallet + card binding + self-service, ops indexer UI, README, video, deck.

If you're solo, run W1 → W3 → W2 (Paystack only) → W4, and use the cut-lines.

## 5. Day-by-day schedule (GMT)

### Day 1: Sat 28 Nov (foundation and unblockers)
| Time | W1 Chain | W2 Payments | W3 Field | W4 Rider/Ops/Pitch |
|---|---|---|---|---|
| 08–10 | Review and merge `feat/v2-real-stack` into a PR (owner approves). Bump SDK to 30.0.0 | **Sign up:** Paystack (test keys), MTN MoMo developer (Collections + Disbursements keys), generate the Channels testnet key | Buy or locate NFC stickers (NTAG215/424) + 1 Android phone with Chrome | Smart Account Kit spike: create a wallet on a phone through `/api/relay` |
| 10–14 | Redeploy **canonical v2** with the owner's identities (`testnet-setup.sh`), re-run `demo-onchain.sh`, update README/TESTNET ids | `docker compose` Anchor Platform quick-run on a VM or laptop; add KGHS to `assets.yaml` and the toml; Stellar Demo Wallet SEP-24 deposit works with the reference server | Web NFC read/write PoC (`NDEFReader.scan()` / `write()`), format `kp1:<card>:<hmac>` | `/api/relay` proxy in `services/api` (Channels client, allow-listed contract + function names, rate limit) |
| 14–19 | Regenerate bindings; event indexer service (getEvents → SQLite, UTC-day totals) | Replace the reference server with the KwanPass business server: SEP-24 interactive page → Paystack charge → webhook → mark the anchor tx complete → KGHS to pool with memo | Device key: generate in the browser, register via ops admin (`register_validator`), sign auth entries, submit via relay | Fix audit P1s #3, #5, #6 |
| **EOD gate** | v2 canonical live | Anchor issues KGHS on a Paystack test payment | NFC tap reads card id on a phone | Passkey wallet created on testnet |

### Day 2: Sun 29 Nov (wire it end to end)
| W1 | W2 | W3 | W4 |
|---|---|---|---|
| `bind_card` admin flow; `max_fare` on TaxiTariff (v2.1) + test; TTL bump script in a cron | Pool watcher: Horizon stream on POOL payments → `top_up_ref(pool, memo_card, amt, sha256(anchor_tx))`. Paystack direct card path. MTN sandbox Collections as a second SEP-24 rail (EUR, labelled) | Validator: NFC tap → `tap_seq` via relay (< 2 s online), offline queue → `tap_batch`, re-queue rule (audit #10), green/red UI | Commuter: sign in with passkey, "My cards", bind (QR or NFC scan of own card), block lost card (`owner_block_card`), history from indexer |
| Agent float: issue KGHS to agent wallets | SEP-24 **withdraw** for drivers: Settlement.withdraw_amount → anchor withdraw → Paystack transfer (test) / MTN Disbursement (sandbox) | Driver: own passkey, `pay_trip` via relay, remove the wall-clock timer | Ops: live taps, revenue by route, splits from the indexer |
| **EOD gate:** NFC tap → fare settles to operator via relayer; Paystack MoMo top-up → card balance up, replay credits once | | | |

### Day 3: Mon 30 Nov (complete rails, harden, record)
* W2: cash agent page (agent passkey → `top_up_ref`); visitor USDC path payment (testnet DEX offer TUSDC/KGHS).
* W1: source-verify WASM on Stellar Expert; security checklist (§7); load test 1,000 taps (25 batches).
* W3: rehearse bus → train (discount) → taxi on 2 phones + 1 card, airplane-mode offline batch.
* W4: README rewrite, architecture diagram, record the **demo video** in the evening, draft the deck.
* **EOD gate:** full demo runs twice clean; video recorded.

### Day 4: Tue 1 Dec (submit)
* 08–12: bug-fix only. Freeze at 12:00. Refill demo cards, bump TTLs, record backup clips.
* 12–14: final README, contract ids, tx links, video upload (unlisted YouTube or Drive).
* **14:00–15:00: submit** (official cutoff time unverified, so assume end of day and don't rely on it).
* After submitting: deck polish for the Dec 4 Accra pitch.

### Cut-lines (drop in this order if behind)
1. MTN MoMo sandbox rail (Paystack already covers GHS MoMo + card).
2. Visitor USDC path payment.
3. SEP-24 withdraw/cash-out (keep `withdraw_amount` on-chain + Paystack transfer test, or show the pending balance).
4. Anchor Platform. Fallback: Paystack webhook → `top_up_ref` directly (still a real provider sandbox, real chain). Say on stage that the anchor is next.
5. NTAG 424 SUN (use NTAG215 + HMAC record).
6. **Never cut:** v2 contracts, relayer, NFC tap, passkey wallet + card binding, idempotent top-up.

---

## 6. Key interfaces (v2, as implemented on `feat/v2-real-stack`)

```rust
// FareEngine (existing + new)
fn top_up(admin_or_relayer: Address, card: u64, amount: i128);                       // existing
fn top_up_ref(payer: Address, card: u64, amount: i128, payment_ref: BytesN<32>) -> bool; // NEW, idempotent
fn tap(validator: Address, card: u64, mode: u32, km: u32) -> i128;                    // existing
fn tap_seq(validator: Address, card: u64, mode: u32, km: u32, client_seq: u64) -> TapResult; // NEW
fn tap_batch(validator: Address, taps: Vec<TapItem>) -> Vec<TapResult>;               // existing
fn bind_card(admin: Address, card: u64, owner: Address);                              // NEW
fn owner_of(card: u64) -> Option<Address>;                                            // NEW
fn owner_block_card(owner: Address, card: u64);                                       // NEW (only admin unblocks)
fn owner_withdraw(owner: Address, card: u64, to: Address, amount: i128);              // NEW (works on blocked cards)
fn upgrade(admin: Address, new_wasm_hash: BytesN<32>);                                // NEW
fn debit_for_taxi(caller_contract: Address, card: u64, amount: i128);                 // existing, TaxiTariff only
// TaxiTariff: quote, get_tariff, set_tariff, set_operator, pay_trip, + upgrade (NEW)
// Settlement: set_split, settle_instant, record_operator_accrual, withdraw, withdraw_amount, pending, + upgrade (NEW)
```

Data keys added: `Owner(card)`, `PayRef(BytesN<32>)`. Error added: `NotOwner = 12`. Events added: `CardBound`, `CardWithdraw`.

Repo layout (existing; additions marked +):
```
contracts/{fare_engine,taxi_tariff,settlement}   apps/web (PWA: commuter, validator, driver, ops)
packages/kwanpass-clients                        services/api (+ relay.ts, + paystack.ts, + watcher.ts, + indexer.ts)
+ services/anchor (Anchor Platform config: assets.yaml, stellar.toml, docker-compose override, business server)
scripts/ (testnet-setup, demo-onchain, refill, bump-ttl)   docs/ (+ STAGING-V2.md, + this PLAN.md)
```

---

## 7. Submission checklist (Dec 1)

- [ ] Public GitHub repo (the repo is **private** today, so decide: make `dr-winner/KwanPass` public, or push a public mirror. Owner's call)
- [ ] README: problem, solution, architecture diagram, **what's real vs sandbox**, how to run, contract ids + Stellar Expert links, tx hashes of the demo run
- [ ] Canonical v2 contract ids deployed, WASM source-verified
- [ ] `cargo test --workspace`, `pnpm -r test`, CI green
- [ ] Demo video 2–3 min (script below), backup clips
- [ ] Deck for Dec 4
- [ ] Security checklist: every write `require_auth` ✔, admin keys never in the browser ✔, relayer key server-side only, TTLs bumped before Dec 4, upgrade path ✔, no PII on-chain ✔, "unaudited, testnet" banner ✔

**Demo video script (~2:30)**
1. 0:00 Problem: an Accra commute is a trotro/Aayalolo bus + train + taxi, each paid in cash; Aayalolo's own e-card ran out (Ghana Business News via Wikipedia).
2. 0:20 Rider signs in with a fingerprint (passkey wallet), links card #… by tapping it on the phone.
3. 0:40 Top up GH₵50 with MoMo: SEP-24 anchor page → Paystack test MoMo → balance updates; show the Stellar Expert tx; replay the webhook → "already credited".
4. 1:05 Bus validator (Android, NFC): tap → GH₵5.00, operator paid; train tap → GH₵4.00 "transfer discount", enforced by the contract.
5. 1:30 Airplane mode: two taps queue → back online → one `tap_batch` settles.
6. 1:50 Taxi: meter quote from the contract → tap → driver paid 97.5% instantly → driver cash-out request.
7. 2:10 Lost card: rider blocks it from the phone (on-chain); balance withdrawn to wallet.
8. 2:20 Ops dashboard: live taps, revenue split. Close with "built on Stellar: SAC, Soroban, SEP-24, passkeys, relayer".

**Pitch deck outline (Dec 4, Accra)**
1. Title + one-liner.
2. Problem with sourced numbers:
   - Greater Accra ~10.2 M trips/day (2022); trotro/bus ≈ 68% of road users; trotro ≈ 70% of work trips (GIZ *Ghana Mobility Study*, 2023).
   - Trotros ~3.5 M passenger trips per weekday, fares GH₵3–10 (MIT *Atlas of Popular Transport*, Accra).
   - "No integrated payment card or ticket system covering all modes" (Accra Street Journal, 31 Oct 2026).
   - Aayalolo fleet up from 80 to 128 buses (Sep 2026), contra-flow being extended to Tema (ISD / MyJoyOnline, 24 Nov 2026).
   - Accra–Tema train is running, GRCL fare GH₵5–7.
3. Why previous attempts stalled: the Aayalolo closed-loop e-card shortage; MMTL Tap n' Go (2024) is a separate closed system (mmt.gov.gh). Adoption numbers: *to verify*.
4. Solution + live demo.
5. How it works on Stellar (diagram).
6. What's real today (tx links) and what needs a partner.
7. Business model: 1.5% platform fee (on-chain split), operator SaaS, float yield via licensed partner.
8. Go-to-market: Aayalolo corridor (Adenta/Amasaman) + Accra–Tema train + one taxi union branch.
9. Regulation and partners (§8).
10. Team.
11. The 30-day Instaward ask.

**30-day Instaward scope (ask: up to US$5k first tranche, to verify against current SCF Instaward guidelines)**
| Week | Milestone (verifiable) |
|---|---|
| 1 | Audit-prep hardening: `max_fare`, NTAG 424 SUN verification, WASM source-verified, threat model update; external review booked |
| 2 | Licensed-partner integration: SEP-24/31 with a Ghana anchor (e.g. SeevCash, to verify) on testnet → mainnet-ready config; KYC (SEP-12) flow |
| 3 | Field pilot: 1 Aayalolo route or 1 trotro station + 1 taxi rank, 50 cards, 3 validators (Android + NFC); daily settlement report |
| 4 | Pilot report: taps, settlement latency, failure/offline rates, rider and driver interviews; mainnet plan with licensed EMI-issued cedi token |

---

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Regulatory:** stored value and holding cedis = e-money / PSP activity (Payment Systems and Services Act 2019, Act 987); VASP Act 2025 (Act 1154) needs BoG/SEC registration or licence for wallet and stablecoin services; BoG FAQ (Feb 2026): prices and wages may not be set in virtual assets | Fares priced in **GHS**; KGHS is a 1:1 token that must be **issued by a licensed bank/EMI** (or replaced by a licensed cedi token, e.g. GHST if it launches on Stellar; it's live on Base today, Stellar "Q3 2026", to verify); KwanPass operates as tech provider; apply to BoG/SEC sandbox |
| No cedi stablecoin on Stellar today | Testnet KGHS for demo; mainnet path: licensed issuer, or USDC rail via a licensed anchor with GHS display (SeevCash anchor: USDC↔GHS via MoMo, to verify) |
| Anchor Platform needs Docker + Kafka + Postgres (won't fit Render free) | Run on a small VM, or a laptop with a Cloudflare Tunnel on pitch day; cut-line 4 fallback (Paystack → `top_up_ref`) |
| MTN sandbox is EUR-only | Label it; Paystack handles GHS MoMo in test mode |
| Unaudited SDKs (Smart Account Kit, our contracts) | Testnet only, small balances, spending-limit policy, external review in the Instaward plan |
| Card cloning (UID/NDEF copy) | HMAC record now; NTAG 424 DNA SUN for the pilot; per-card daily cap limits loss; owner self-block |
| Validator key theft | Per-device keys, revocable (`register_validator active=false`), cap per card, operator monitoring via indexer |
| Driver meter inflation | `max_fare` ceiling, quote shown before tap, `trip_hash` + GPS trace hash for disputes |
| Testnet hiccups / Friendbot / RPC on pitch day | Pre-funded backup identities and cards, TTL bump before Dec 4, recorded backup video |
| Channels fair-use limit | Keep the fee-bump fallback via our own sponsor key in `/api/relay` |
| Render free tier cold starts | Warm-up ping before demos; or paid instance for Dec 1–5 |

---

## 9. Done tonight (files)

* `contracts/fare_engine/src/lib.rs`: v2 functions (`top_up_ref`, `bind_card`, `owner_of`, `owner_block_card`, `owner_withdraw`, `tap_seq`, `upgrade`), cfg fix.
* `contracts/fare_engine/src/test.rs`: 7 new tests (27 total in the crate, 45 in the workspace, all passing).
* `contracts/settlement/src/lib.rs`, `contracts/taxi_tariff/src/lib.rs`: admin `upgrade`.
* `docs/STAGING-V2.md`: Testnet ids and tx hashes for every v2 call.
* `.env.testnet`, `.stellar-cli/` (gitignored, staging identities on the box only).
* Toolchain on the box: rustup stable 1.100.1 + `wasm32v1-none`, stellar-cli 30.0.1 (`~/.local/bin/stellar`).
