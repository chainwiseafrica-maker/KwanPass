# Stellar-native integrations (branch `feat/stellar-integrations`)

Everything on-chain uses Stellar's own tooling. Paystack (test mode) is only the cedi
payment leg inside our anchor's SEP-24 interactive page.

```
rider phone (passkey)        validator phone (device key)          driver
   │ Smart Account Kit           │ signs tap_seq auth only
   ▼                             ▼
 services/gateway ── /api/relay ──► OpenZeppelin Channels (channel accounts pay fees)
   │  /api/cards/bind (card proof → admin bind_card)
   │  /api/topups/sep24 (SEP-10 as pool, memo = card) ──► KwanPass Anchor (Anchor Platform)
   │  pool watcher: KGHS into pool → FareEngine.top_up_ref (sha256 op id)      │
   │                                                       services/anchor ─ Paystack MoMo/card
   ▼                                                        verify + webhook → KGHS payment
 FareEngine / TaxiTariff / Settlement (Soroban, v2 staging)
```

| Piece | Stellar tool | Where |
|---|---|---|
| Fee sponsorship | OpenZeppelin Channels (`@openzeppelin/relayer-plugin-channels`) | `services/gateway/src/channels.ts`, allow-list in `policy.ts` |
| Sponsored-call client | stellar-sdk simulate + `authorizeEntry` | `packages/kwanpass-clients/src/sponsored.ts` |
| Rider wallet | Smart Account Kit 0.11 (OZ stellar-accounts v0.8 smart account + WebAuthn verifier) | `apps/web/src/passkey.ts`, `/wallet` |
| Card ownership | FareEngine v2 `bind_card` / `owner_of` / `owner_block_card` / `owner_withdraw` | gateway `/api/cards/bind`, `/wallet` |
| Top-ups | Stellar Anchor Platform 5.0.1 (SEP-1/10/24/45) + our business server | `services/anchor` |
| Wallet side of SEP-10/24 | stellar-sdk `WebAuth` | `services/gateway/src/sep24.ts` (verified against testanchor.stellar.org) |
| Taps | Web NFC `NDEFReader` + QR fallback, `tap_seq` idempotency | `apps/web/src/nfc.ts`, `pages/NfcTapPanel.tsx` |

## Card tags
`kwanpass:2:<card>:<proof>` on the NFC tag / QR, where `proof = HMAC-SHA256(CARD_PROOF_SECRET, "kwanpass-card:v2:<card>")[:16 bytes]`.
Taps need only the card id; linking a card to a wallet needs the proof. Pilot cards: NTAG 424 DNA with SUN.

## Device keys
A validator phone generates its own key (localStorage). Ops enrols it with
`services/gateway/scripts/register-device.ts <device> <operator>`: creates the account at the
1 XLM base reserve (a G-address must exist to authorize Soroban calls) and calls
`register_validator` through the relay. The device never pays fees.

## Run locally (testnet, staging v2 contracts)
```bash
# anchor
COMPOSE_OVERRIDE=docker-compose.hostnet.yaml DOCKER="sudo -E docker" services/anchor/platform/start.sh
(cd services/anchor && ENV_FILES=../../../kwanpass-secrets/anchor.env,../../../kwanpass-secrets/paystack.env KGHS_ISSUER=GA4E… pnpm start)
# gateway (relay + bind + SEP-24 wallet + pool watcher)
(cd services/gateway && ENV_FILES=../../../kwanpass-secrets/gateway.env,../../../kwanpass-secrets/channels.env PORT=8795 ALLOWED_ORIGINS=http://localhost:5180 pnpm start)
# web against staging (passkeys need localhost or HTTPS, not an IP)
(cd apps/web && VITE_KWANPASS_CONFIG=kwanpass.local.json npx vite --port 5180   # local gateway on :8795; the default config points at the Render gateway)
```
Env files live outside git in `/workspace/kwanpass-secrets/` (gateway.env, channels.env, anchor.env, paystack.env).

## End-to-end on testnet (2026-11-28)
| Flow | Tx |
|---|---|
| tap_seq via Channels (Node device) | `26b0a567e1e5b3b6b5dc310d074e9f93854b78f44c3f248661901d58804e5a59` |
| SEP-24 deposit (Paystack test MoMo 0551234987) → anchor KGHS payment | `cdb186f55a81fde45b6999bdec26bb55b84dd78b16492d3ca288010b0fc40573` |
| pool watcher → top_up_ref (card 5002, +10) | `e7378146bcc3b01e41d8601b5c19fd44348b8afabba4344a3f000c8f75e1038e` |
| Passkey smart wallet deploy via relay (`CDIAEA…XFOXA7`) | `1f899f84d6aa6a84a436d8a7afc9184bb295c5033d1465ec95bbb78b3d5fd324` |
| bind_card 5003 → wallet | `dd7b3f452d0365a0245fa98b527f4e78a4b1327bcceea25e95fca86c390d8599` |
| SEP-24 from /wallet popup → KGHS payment | `e85b289a6397a8ef7df9becbd386ec51d501a89eb01822b3e77d1cc7d37580fe` |
| top_up_ref (card 5003, +20) | `9461136a48ae45e17e408da41869916e0a3706e6b6421f73569028147c48c7c5` |
| owner_withdraw 2.00 (passkey) | `0a9f7a8df7d4a51dc96b1d968ac0a753e8e136d62d85b7d4f50eb41c419d2bc8` |
| owner_block_card (passkey) | `d0c542018f77f3417c65a2c11ff44b048561c98fad86b9be58818dc770164f02` |
| device enrol: account / register_validator | `1e4bd41e…87a59dd` / `f215b6e46b3f52d0b148ddec1092643eb5bb879b0886e6c5131fe8a286279590` |
| browser validator tap_seq (device key, sponsored) | `31de01016a530b12542b80b9c0a9594630c0b09b904149f44bc5e3af6312b654` |

Anchor: SEP-10 signing key `GBRG2RFHCT6XPAE62RJMBOEKSS6JL2PMWTV2AM5NHXBVI2HBK34R722U`, distribution `GAW4MWNVDXN3ENUO2BIQSHHRGI3ZGIHMD6N7FDGKBDHFOXJ6DRPTXK7X` (trusts `KGHS:GCVBIQXSYXCZIHB42V6EOIIFRJXF4YKFX7EL2B2HTKQUOZIIZNM4APBC`).


## Update: Stellar-native by default, exactly-once payout, deploy kit
- **No hosted signer.** `apps/web/server` (the all-keys demo signer) and `services/api` (sandbox MoMo, admin-signed top-up/cash-out) are deleted. The web app loads `kwanpass.staging.json` by default. The validator signs with its own device key and the relay pays fees; riders top up through SEP-24; drivers and operators need their own wallet. The only "demo" is **Try it** in the Network sheet: a real passkey wallet plus Paystack's test checkout.
- **Anchor double-pay race closed.** The KGHS payment is a signed envelope with a fixed sequence number and a 120 s time bound, persisted (hash + XDR) before the first submit. After a timeout or crash the anchor looks the hash up, then resubmits the identical envelope (same sequence: the network applies it at most once). It builds a new envelope only after the old one has expired without landing. Tests: applied-but-no-reply, lost-before-apply, expired envelope, crashed worker.
- **Paystack test card** payment completed end to end through the anchor (`services/anchor/scripts/sep24-drive.sh <card> <amount> test_card`, test-mode only, via the Charge API because the hosted checkout needs a browser).
- **Deploy kit:** `deploy/` (compose, Caddy HTTPS, bootstrap, `.env.example`). See `deploy/README.md`.

## Update: first-run onboarding, passkey sign-in for Driver and Ops, scoped ops role
Branch `feat/onboarding-passkey`.

**Rider onboarding (`/start`).** A new rider goes from zero to riding with three real transactions:
1. A passkey smart wallet (Smart Account Kit), deployed through the relay.
2. A virtual card bound to that wallet. `POST /api/cards/issue {owner}` on the gateway does this:
   - It only issues to a deployed smart account of an approved wasm build.
   - It picks a free id in 7,000,000–7,999,999 (no owner, zero balance).
   - The back office signs `bind_card`.
   - One card per wallet (`data/issued-cards.json`), 5 per IP per hour.
   - The card's possession proof is **not** returned: taps need only the id, and a QR shown at a validator must not let the scanner re-link the card.
3. A first SEP-24 top-up through the KwanPass anchor with Paystack test mode.

**Driver page.** "Sign in with passkey" (or create a passkey wallet) replaces the need for an external wallet; the wallet kit stays as an alternative.
- `TaxiTariff.pay_trip` only requires the driver's own auth, so any smart account can drive.
- `Settlement.withdraw` / `withdraw_amount` pay KGHS to the passkey wallet.
- Both are signed by the passkey and fee-sponsored by the relay. Both were already on the relay allow-list.

**Ops role.** FareEngine had a single admin, so a passkey operator could not do anything. Instead of shipping an admin key to the client, the FareEngine has a scoped role:

| Function | Who |
|---|---|
| `set_ops(admin, who, enabled)` | admin only; emits `OpsRoleSet` |
| `is_ops(who)` | read |
| `ops_set_card_blocked(ops, card, blocked)` | ops role; emits `OpsCardBlock` (fraud desk: block a reported card, lift a holder's freeze after checks) |
| `ops_set_validator_active(ops, validator, active)` | ops role; emits `OpsValidatorActive`. It only flips `active` on an existing registration. The operator it pays can't change, so the role can't redirect revenue. |

The role **cannot** change fares, tariffs or splits, register new validators, bind cards, credit balances, or upgrade contracts. Those stay with the admin key, which lives only on the server (gateway env / box CLI identity).

How the role is granted (both paths run on the server, never in a browser):
- **Box script:** `FARE_ENGINE=C… scripts/grant-ops-role.sh <C-address> [true|false]`. It signs `set_ops` with the local `admin` identity, and `false` revokes the role.
- **Invite code:** `POST /api/ops/enrol {owner, code}`, only when `OPS_INVITE_CODE` is set in the gateway env.
  - The code is compared in constant time.
  - The owner must be an approved smart-account build.
  - Attempts are rate limited.
  - The gateway signs `set_ops` with the admin key it already holds for `bind_card`.
  - Leave `OPS_INVITE_CODE` unset to close self-service.

The relay sponsors `ops_set_card_blocked` and `ops_set_validator_active`. It never sponsors `set_ops`, `set_card_blocked`, or the other admin entry points.

**Contract upgrade.** The staging FareEngine `CD4S42QG…O3675` was upgraded in place with `scripts/upgrade-fare-engine.sh`, which runs `upgrade` signed by the admin key on the box.
- New wasm hash: `31e81bb0be870da0bc07511d46d3484ced0f51eccb82623ecd2d8cc608822a98`. The previous one, `77fa5710…41e32f` (soroban-sdk 30.0.0-rc.1), is the rollback target.
- The new `DataKey::Ops` variant is appended, so existing storage keeps its encoding. Config, balances, owners and validators read back the same after the upgrade.
- Contract tests: 47, up from 45. Two new tests cover role grant, revoke and scope, and switching a validator without moving its revenue.

### Testnet evidence, browser e2e (2026-11-28, virtual WebAuthn authenticator)
Scripts: `apps/web/scripts/e2e-onboarding.mjs`, `e2e-driver-passkey.mjs`, `e2e-ops-passkey.mjs`. With `AXE=…/axe.min.js` they also run axe-core (WCAG 2.2 AA) at each state.

| Flow | Tx |
|---|---|
| FareEngine upload / `upgrade` (ops role) | `d074061d470654886f6e657860ada86094d89edf2b0e2729ee8a215284068e95` / `06467015b175eade98e1a0d1e2129ab8052b3f38d4c329c757ea99166bb044d0` |
| Onboarding: passkey wallet deploy (`CC6LDDJO…7I4V`) | `425b78e6d689fd138b43ffc36ba45f6b95a9720b00ce8723dd2e62752fbaa855` |
| Onboarding: virtual card 7372102 `bind_card` | `3e0f684d410370b185977e845c2a6c0745d4bbf869fac7ade55d30fb2a9625a7` |
| Onboarding: SEP-24 GHS 50 (Paystack test MoMo) → anchor KGHS payment | `c996a81f0c359d853c7a5319f1098b7b2f94768ab04a104c4ddc1502ad08bab2` |
| → pool watcher `top_up_ref` (card 7372102 +50) | `4c267d13b38c23f50be08360ce38b62f814a04ea5290695f51a9cdf6bcc1d296` |
| Driver: passkey wallet deploy (`CC6H5MIG…WKCJ`) | `09758633194b135ec08f19b5e28b6d881b4a33212df0ffc68962b7ffd1a25768` |
| Driver: `pay_trip` 3.2 km, passkey-signed | `31b59565306a279a56a20f0effa663efcaf8571f1b81175d4342779a1d39fad2` |
| Driver: `withdraw` GHS 19.11, passkey-signed | `12d8aadf3e4209a98b9b9df7f0a335770f4023c1c032943c7d6f4087e71fc8fa` |
| Ops: passkey wallet deploy (`CD4CHTG3…WSKV`) | `8438d497ce1864be1b57e9bbdd63aa6ce228c602305cd95656ef8f349814d08b` |
| Ops: `set_ops` by invite (back office) | `959d74708d90203fd2bab18e0f420112f348480281bb9c8263208d33e1506a88` |
| Ops: `ops_set_card_blocked` true / false, passkey | `796a63cdc03248c8649720d1382f6ebd0484e0ead3284dfc1169c970ddf0bb2a` / `4110dad4c53e2c9e0e96eb9c334e6fbf3d2675a7f6f115156a17b6cef85f9c4e` |
| Ops: `ops_set_validator_active` off / on, passkey | `9199b0081c255725924d60c97a54d25b5b8dca697c258a48f15efe0a9932e3f8` / `d6e640fd07d0e2995620797b598b3a4dbfcc17e7a5e8e888a4a689f7b56e9774` |
| Box script `grant-ops-role.sh` grant / revoke | `c94de68c25576b00d75e292eb2db6e028f7522fe30975d42197a47e8e1200026` / `3d71f94272e596793416baacbfa2aface064c7e65110aa25227869ce8ce5f613` |

An earlier full run (wallet `CAVWBYQP…T6RZ`, card 7794266, GHS 20) is also on-chain: deploy `7c44e251…`, bind `19f70914…`, KGHS `1cfa3e43…`, `top_up_ref` `8025f2e0…`, `pay_trip` `db788c65…`, `withdraw` `c714e425…`.

Screenshots: `docs/screenshots/onboarding-passkey/`.
