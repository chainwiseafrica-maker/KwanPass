# KwanPass Anchor (KGHS)

Our own SEP-24 anchor for the KGHS test asset, built on the **Stellar Anchor Platform**
(SEP-1/10/24/45 servers, transaction state machine, Stellar observer) plus this Node
business server, which replaces the SDF reference server:

- `GET /sep24/interactive` – the interactive deposit page (verifies the platform's
  `sep24_interactive` JWT), Paystack checkout: **mobile money** (`/charge`) or **card**
  (Paystack hosted checkout). The page follows the app's Daylight Kente design (docs/DESIGN.md
  §5.10): quick amounts, MoMo number masking and Ghana-network detection, a five-step status
  timeline, and a success card with the Stellar tx and an explorer link. It is one self-contained
  HTML response (inline CSS/JS) that loads nothing from other hosts: Archivo is served from
  `/sep24/assets/archivo.woff2` (SIL OFL 1.1) and the CSP stays `default-src 'self'`.
- Payment is confirmed **server-side only**: `GET /transaction/verify/:reference` (status poll,
  card return) and the `charge.success` **webhook** (`x-paystack-signature` HMAC-SHA512,
  then re-verified). Amount + currency must match exactly.
- Platform JSON-RPC: `request_offchain_funds` → `notify_offchain_funds_received` →
  KGHS payment from the distribution account (memo = the wallet's memo, i.e. the card id) →
  `notify_onchain_funds_sent`. Each step is an atomic compare-and-set in SQLite, so the
  poll, the return URL and the webhook can race without ever paying twice.
- `/callbacks/event` receives platform events (JWT `callback_api`).

The KwanPass gateway (`services/gateway`) is the *wallet*: it authenticates the custodial
pool with SEP-10 and opens deposits with `memo_type=id, memo=<card>`. Its pool watcher
credits the card on-chain with `FareEngine.top_up_ref` (ref = sha256 of the Stellar
operation id), fee-sponsored through OpenZeppelin Channels.

## Run (testnet)

```bash
platform/start.sh                       # keys, KGHS trustline + float, config, docker compose
# on hosts without bridge networking:
COMPOSE_OVERRIDE=docker-compose.hostnet.yaml DOCKER="sudo -E docker" platform/start.sh
ENV_FILES=../../../kwanpass-secrets/anchor.env,../../../kwanpass-secrets/paystack.env \
  KGHS_ISSUER=G... pnpm start           # business server on :8092
```

Secrets live outside git (`kwanpass-secrets/anchor.env`, `paystack.env`).

## Hosting

| Piece | Needs |
|---|---|
| Anchor Platform (JVM) | ~1 GB RAM; public HTTPS on a real domain (stellar.toml at `/.well-known/stellar.toml`, `SEP10_HOME_DOMAINS` = that domain) |
| Kafka (events) | ~400 MB RAM (heap capped at 384 MB) |
| Postgres 15 | ~100 MB RAM + a volume |
| Business server (Node) | ~100 MB; public HTTPS (interactive page + Paystack webhook URL) |

Total ≈ 2–3 GB RAM, so a 4 GB VM with Docker (e.g. Hetzner CX22, DigitalOcean 4 GB,
Fly.io machines, Railway) – Render's free tier cannot run it. Platform API port 8085
must stay private.
