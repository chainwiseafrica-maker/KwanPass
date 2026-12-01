# Hosting

The live stack is three Render services plus the static PWA. Blueprint files are `render.yaml` (web + gateway) and `render.anchor.yaml` (Anchor Platform + business server). See the README for the public hosts.

| Service | Role |
|---|---|
| `kwanpass-web-stellar-qns7` | Static Vite build of `apps/web`. SPA rewrite `/*` → `/index.html`. |
| Gateway (qns7) | Fee relay, card issue, pool watcher, KYC proxy. `services/gateway`. |
| Anchor Platform + `anchor-biz` | SEP-24 with Paystack test mode. `services/anchor`. |

## Local

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

Vite serves `http://127.0.0.1:5173` and proxies `/api` to the public gateway unless `VITE_GATEWAY_ORIGIN` is set. A local gateway needs the env names in `deploy/.env.example` (never commit secrets).

## What is not hosted

The v1 payment API and all-keys demo signer are gone. There is no `kwanpass-api` or `kwanpass-signer` service. Top-up is SEP-24; validators and drivers sign with their own device or passkey; the gateway sponsors allowlisted calls only.

## Secrets

Secrets live in the Render dashboard (and a local gitignored `.env`). Committed templates with no secret keys are `.env.example`, `deploy/.env.example`, and `services/anchor/platform/dev.env`. Do not commit a `.env` file.
