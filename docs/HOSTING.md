# Hosting the judge demo

Judges open the web app on GitHub Pages. The payment API and the demo signer run as two free web services. The browser calls those hosts. Signing keys stay in the host environment.

After the owner steps below, the site is:

https://dr-winner.github.io/KwanPass/

| Route | Page |
|---|---|
| `/` | Landing |
| `/commuter` | Card, balance, sandbox top-up |
| `/validator` | Bus and train tap |
| `/driver` | Taxi meter and cash-out |
| `/ops` | Fares and the live feed |

The path prefix is `/KwanPass/` because this is a project site on `dr-winner.github.io`. A refresh of `/KwanPass/commuter` loads `404.html`, which is a copy of the built app, and the router reads the URL.

This repository contains the workflow and the host blueprint. It does not create the Render account, change the repository visibility, or turn Pages on. Those steps are at the end.

## What the repo already contains

- `.github/workflows/pages.yml` builds `apps/web` and deploys `dist` to GitHub Pages on every push to `main`, and when someone runs the workflow by hand.
- The Pages build sets `VITE_BASE=/KwanPass/`. `VITE_API_URL` and `VITE_SIGNER_URL` come from repository Actions variables. Empty values keep the relative paths used by `pnpm dev`.
- `render.yaml` defines `kwanpass-api` and `kwanpass-signer` on Render's free plan, region Frankfurt.
- `DEMO_MODE=1` on both services.

## Demo limits

`DEMO_MODE=1` applies these limits. Amounts are KGHS.

| Limit | Value |
|---|---:|
| One top-up | 100 |
| One card, one UTC day | 200 |
| All cards, one UTC day | 400 |
| API posts per address per minute | 20 |
| Signer posts per address per minute | 30 |
| Pool reserve | `DEMO_POOL_RESERVE_GHS` |

The three buttons on the commuter page are 20, 50, and 100, so a judge can still run the 50 KGHS pitch. A larger amount is rejected and `FareEngine::top_up` is not called.

The day counters live in the API's SQLite file. A free Render service deletes local files when it sleeps, so those counters reset on the next wake. The pool reserve does not. Before each top-up the API reads the pool account's KGHS balance on Horizon and refuses the payment when the balance would fall below the reserve.

On 26 Nov 2026 the pool `GD4DBWJRSYOEYMJGYLQC6HED52Y3SPZ3A3XYXAICKG5P3RVNETXZGGQJ` held 9997640 KGHS. The blueprint sets `DEMO_POOL_RESERVE_GHS` to 9996640, which leaves 1000 KGHS for the public demo.

Recompute that reserve before a long judging window:

```bash
curl -sS https://horizon-testnet.stellar.org/accounts/GD4DBWJRSYOEYMJGYLQC6HED52Y3SPZ3A3XYXAICKG5P3RVNETXZGGQJ
```

Subtract the KGHS you are willing to spend from the `KGHS` balance, and set `DEMO_POOL_RESERVE_GHS` to that integer in the Render dashboard for `kwanpass-api`. Redeploy is not required for an environment variable change if you save it and restart the service.

Demo mode also refuses to start when `NETWORK_PASSPHRASE` is not `Test SDF Network ; September 2015` or when `RPC_URL` does not contain `testnet`. Leave both unset. The defaults in `packages/kwanpass-clients/src/default-network.json` are the canonical Testnet ids.

The yellow banner on every page reads "Stellar Testnet · demo KGHS is not real money".

## Secrets

The blueprint marks every secret `sync: false`. Render asks for the value in the dashboard. Paste from the canonical `demo.env`. Do not commit that file, and do not add any `*_SECRET` variable to the GitHub Actions build.

`kwanpass-api`:

- `WEBHOOK_SECRET`
- `POOL_SECRET`
- `DRIVER_SECRET`
- `OPERATOR_SECRET`

`kwanpass-signer`:

- `WEBHOOK_SECRET` (the same value as the API)
- `ADMIN_SECRET`
- `POOL_SECRET`
- `VALIDATOR_SECRET`
- `DRIVER_SECRET`
- `OPERATOR_SECRET`

`PAYMENT_API_HOST` is filled from the API service hostname. The signer calls `https://` that host. `APP_ORIGINS` is `https://dr-winner.github.io`, which is the browser origin of the Pages site. There is no wildcard.

Contract ids do not need to be set. The published defaults are the canonical deployment in `docs/TESTNET.md`.

## Free-plan limits

Render gives each workspace 750 free instance hours per calendar month. Both services draw from that pool while they are awake. A service with no requests for 15 minutes sleeps, and the next request takes about a minute to wake. Sleeping services do not consume hours. Leave both idle when judges are not clicking through the demo. Local SQLite and the in-memory rate limits reset on sleep. The pool reserve still holds.

## Owner steps

### 1. Make the repository public

GitHub Pages on a free account serves a public repository. This repository is private.

1. Open https://github.com/dr-winner/KwanPass/settings
2. Under **Danger Zone**, choose **Change repository visibility**, then **Change to public**.
3. Confirm.

### 2. Turn on GitHub Pages

1. Open https://github.com/dr-winner/KwanPass/settings/pages
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.

### 3. Create the Render services

1. Create an account at https://render.com . The free web service plan does not ask for a card.
2. In the dashboard, choose **New**, then **Blueprint**.
3. Connect GitHub and select `dr-winner/KwanPass` on branch `main`. Apply `render.yaml`.
4. Confirm both services use the **Free** plan.
5. Paste the secret values listed above when Render prompts for them. Leave none of them empty.
6. Deploy, and wait until both health checks at `/api/health` return `"network": "testnet"` and `"demo": true`.

Copy the two `onrender.com` URLs. They look like `https://kwanpass-api.onrender.com` and `https://kwanpass-signer.onrender.com`.

### 4. Set the Pages build variables

Do this after the Render URLs exist. An earlier Pages build has empty API URLs and the buttons cannot reach Testnet.

1. Open https://github.com/dr-winner/KwanPass/settings/variables/actions
2. Add a repository variable `VITE_API_URL` with the API origin and no trailing slash.
3. Add a repository variable `VITE_SIGNER_URL` with the signer origin and no trailing slash.

These are public origins, not secrets. Do not put a seed in either variable.

### 5. Deploy the site

Merge the hosting branch to `main`. The **pages** workflow builds and deploys.

If that build ran before the variables existed:

1. Open https://github.com/dr-winner/KwanPass/actions/workflows/pages.yml
2. Choose **Run workflow** on `main`.

Then open https://dr-winner.github.io/KwanPass/ . The Testnet banner is on the landing page. A 50 KGHS sandbox top-up on a fresh card should show a Stellar Expert link. An amount above 100 KGHS should show the cap error and should not move the pool balance.

The first request after a sleep can take about a minute. Wait for the Render wake-up page to finish, then retry the click.

## Build the Pages bundle locally

```bash
VITE_BASE=/KwanPass/ \
VITE_API_URL=https://kwanpass-api.onrender.com \
VITE_SIGNER_URL=https://kwanpass-signer.onrender.com \
pnpm --dir apps/web build
```

`apps/web/dist/404.html` is the SPA fallback. `dist/` stays untracked.

## Still out of scope

Real cedis, a live MTN MoMo transfer, NFC validators, and a licensed SEP-24 anchor. The checkout on the public site is the same labelled sandbox as the local pitch.
