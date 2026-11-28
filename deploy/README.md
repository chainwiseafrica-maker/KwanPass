# Deploy kit: anchor + gateway on one Docker VM

Brings up, behind automatic HTTPS:

| Service | What it is | Reachable at |
|---|---|---|
| caddy | TLS (Let's Encrypt), routing | ports 80, 443 (the only published ports) |
| platform | Stellar Anchor Platform 5.0.1 (SEP-1/10/24/45), pinned by digest | `https://HOST/.well-known/stellar.toml`, `/auth`, `/sep24/...` |
| anchor | our business server: SEP-24 interactive page, Paystack, KGHS payout | `https://HOST/sep24/interactive`, `/paystack/webhook` |
| gateway | fee relay (OpenZeppelin Channels), card binding, SEP-24 wallet client, pool watcher | `https://HOST/gw/api/...` |
| kafka, db | Anchor Platform dependencies | internal only |

Port **8085** (Platform API) is not published: it has `expose` only, so just the `anchor` container can reach it.

## What you need
- A Linux VM with Docker + the compose plugin, ports 80 and 443 open, **2 vCPU / 4 GB RAM** (two JVMs + Postgres). x86-64.
- Nothing else for the hostname: with no domain, bootstrap uses `<ip-with-dashes>.sslip.io` (free, no signup) and Caddy gets a real certificate for it. `nip.io` works the same way (`PUBLIC_HOST=203.0.113.9.nip.io`). A domain you own also works: set `PUBLIC_HOST` and point its A record at the VM first.
- Your Paystack **test** secret key, and the testnet `ADMIN_SECRET` (FareEngine admin) and `POOL_SECRET` (pool account) you already use.

## Run
```bash
git clone https://github.com/dr-winner/KwanPass && cd KwanPass && git checkout feat/stellar-integrations
cd deploy
./bootstrap.sh            # creates .env and stops if PAYSTACK_SECRET_KEY / ADMIN_SECRET / POOL_SECRET are empty
$EDITOR .env              # fill those three (and ISSUER_SECRET once, to fund the KGHS float)
./bootstrap.sh            # generates every other secret, provisions accounts, builds, starts, waits for HTTPS
```
Re-run `./bootstrap.sh` after any `git pull`. It is idempotent.

What bootstrap does: detects the public IP and picks the sslip.io name; generates random JWT/DB/session/card-proof secrets (`.env` is chmod 600 and git-ignored); fetches a free Channels testnet key; creates and funds the SEP-10 signing and distribution accounts, adds the KGHS trustline and (if `ISSUER_SECRET` is set) moves a 10,000 KGHS float, then clears `ISSUER_SECRET` from `.env`; renders the Anchor Platform config; builds the Node image; `docker compose up -d`; waits until `stellar.toml` answers over HTTPS.

## After it is up
1. **Paystack webhook** (test mode): Settings > API Keys & Webhooks > Test Webhook URL = `https://HOST/paystack/webhook`. Optional: payment is also verified server-side by polling, so the webhook only makes it faster.
2. **Web app**: set `gateway.url` to `https://HOST/gw` in `apps/web/public/kwanpass.staging.json`, add the web origin to `WEB_ORIGINS` in `.env`, re-run `./bootstrap.sh`, redeploy the static site. The Render CSP already allows `*.sslip.io` and `*.nip.io`.
3. **Check**: `curl https://HOST/.well-known/stellar.toml`, `curl https://HOST/gw/api/health`, and confirm 8085 is not exposed: `curl -m3 http://HOST:8085` must fail.
4. **Wallet compatibility**: the Stellar Lab / Demo Wallet can use `HOST` as the home domain (SEP-10 + SEP-24 deposit).

## Operating notes
- State to back up: volumes `anchor-db` (Postgres) and `anchor-data` (deposit ledger, includes the persisted payment envelopes), plus `.env`.
- Logs: `docker compose -f docker-compose.prod.yml logs -f anchor gateway platform`.
- Testnet resets (Stellar resets it periodically) invalidate accounts: delete `SEP10_SIGNING_SEED=`/`DISTRIBUTION_SECRET=` values and re-run bootstrap.
- The gateway rate-limits per client IP and sees Caddy's address unless you add forwarded-IP handling; the relay is also protected by its allow-list (contracts, functions, wallet wasm hashes).
- Mainnet is a different job: a licensed e-money issuer for KGHS, a live Paystack account and a real float. See `docs/STELLAR-INTEGRATIONS.md`.

## Tested here
Image builds, the provisioning script runs against Stellar testnet, `docker compose config` shows only 80/443 published, and the Caddyfile validates. The full stack on a public VM (certificate issuance, Caddy routing end to end) has not been run: the dev box's Docker bridge networking is blocked, so it ran the same services with host networking.
