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
(cd apps/web && VITE_KWANPASS_CONFIG=kwanpass.staging.json npx vite --port 5180)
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

Anchor: SEP-10 signing key `GBRG2RFHCT6XPAE62RJMBOEKSS6JL2PMWTV2AM5NHXBVI2HBK34R722U`, distribution `GCZY4WHQRFIB7MRBAGKSSH6JIP4OEWKSPOZMPO7CY6IKD3C2E27ZU4VA` (10,000 KGHS float).


## Update: Stellar-native by default, exactly-once payout, deploy kit
- **No hosted signer.** `apps/web/server` (the all-keys demo signer) and `services/api` (sandbox MoMo, admin-signed top-up/cash-out) are deleted. The web app loads `kwanpass.staging.json` by default. The validator signs with its own device key and the relay pays fees; riders top up through SEP-24; drivers and operators need their own wallet. The only "demo" is **Try it** in the Network sheet: a real passkey wallet plus Paystack's test checkout.
- **Anchor double-pay race closed.** The KGHS payment is a signed envelope with a fixed sequence number and a 120 s time bound, persisted (hash + XDR) before the first submit. After a timeout or crash the anchor looks the hash up, then resubmits the identical envelope (same sequence: the network applies it at most once). It builds a new envelope only after the old one has expired without landing. Tests: applied-but-no-reply, lost-before-apply, expired envelope, crashed worker.
- **Paystack test card** payment completed end to end through the anchor (`services/anchor/scripts/sep24-drive.sh <card> <amount> test_card`, test-mode only, via the Charge API because the hosted checkout needs a browser).
- **Deploy kit:** `deploy/` (compose, Caddy HTTPS, bootstrap, `.env.example`). See `deploy/README.md`.
