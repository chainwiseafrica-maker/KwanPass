> **Stale.** stale, see docs/HANDOFF.md and README.md; rewrite tracked in docs/contracts/03-docs-truth.md.

> **Superseded (28 November 2026).** This describes the v1 payment API and demo signer, which were removed. The live stack is the gateway, the SEP-24 anchor and the static site defined in `render.yaml` and `render.anchor.yaml`; see the README.

# Hosting the judge demo

One Render Blueprint serves the web app, the payment API, and the demo signer. The repository stays private. Signing keys stay in the API and signer environment.

After the steps below, the dashboard shows three services:

| Service | What it is |
|---|---|
| `kwanpass-web` | Static site. Routes `/`, `/commuter`, `/validator`, `/driver`, `/ops`. |
| `kwanpass-api` | Top-up, sandbox checkout, cash-out. |
| `kwanpass-signer` | Validator, driver, and admin signatures, plus the HMAC on top-up and cash-out. |

The web URL looks like `https://kwanpass-web.onrender.com`. Render prints the real URL on the service page. Use that one if the name already exists and Render adds a suffix.

## What the blueprint does

`render.yaml` defines all three.

- `kwanpass-web` is `type: web` with `runtime: static`. The build is `pnpm --filter @kwanpass/web build` (the package name is `@kwanpass/web`). The published directory is `apps/web/dist`. The Vite base is `/` because the build does not set `VITE_BASE`. A request that does not match a file is rewritten from `/*` to `/index.html`, so a refresh of `/commuter` still loads the app.
- `VITE_API_URL` and `VITE_SIGNER_URL` are the public hostnames of `kwanpass-api` and `kwanpass-signer` (`RENDER_EXTERNAL_HOSTNAME`). Vite reads them at build time. A bare hostname is called over `https://`.
- `APP_ORIGINS` on the API and the signer is the public hostname of `kwanpass-web`. A bare hostname is allowed as `https://` that host. There is no wildcard.
- `PAYMENT_API_HOST` on the signer is the API's public hostname. The signer calls it over `https://`.
- `DEMO_MODE=1` on the API and the signer.

`fromService` `property: host` is the private-network name. The browser cannot use that name, so the blueprint uses `envVarKey: RENDER_EXTERNAL_HOSTNAME` instead.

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

The bus and train cap is 20 KGHS per card per UTC day. Taxis are charged in full and do not use it. The demo keeps cards 1001–1040. If the stored card cannot take a bus fare plus a discounted train fare, the app switches to the next card that can and shows a short banner. When all forty are spent, the app says the cap resets at 00:00 UTC. It does not show a raw contract error on the first tap. The cap itself resets on the ledger day boundary. Nothing in the demo rewrites it.

The day counters live in the API's SQLite file. A free Render service deletes local files when it sleeps, so those counters reset on the next wake. The pool reserve does not. Before each top-up the API reads the pool account's KGHS balance on Horizon and refuses the payment when the balance would fall below the reserve.

On 26 Nov 2026 the pool `GD4DBWJRSYOEYMJGYLQC6HED52Y3SPZ3A3XYXAICKG5P3RVNETXZGGQJ` held 9997640 KGHS. The blueprint sets `DEMO_POOL_RESERVE_GHS` to 9996640, which leaves 1000 KGHS for the public demo.

Recompute that reserve before a long judging window:

```bash
curl -sS https://horizon-testnet.stellar.org/accounts/GD4DBWJRSYOEYMJGYLQC6HED52Y3SPZ3A3XYXAICKG5P3RVNETXZGGQJ
```

Subtract the KGHS you are willing to spend from the `KGHS` balance, and set `DEMO_POOL_RESERVE_GHS` to that integer on `kwanpass-api`. Save the variable and restart that service.

Demo mode also refuses to start when `NETWORK_PASSPHRASE` is not `Test SDF Network ; September 2015` or when `RPC_URL` does not contain `testnet`. Leave both unset. The defaults in `packages/kwanpass-clients/src/default-network.json` are the canonical Testnet ids.

The yellow banner on every page reads "Stellar Testnet · demo KGHS is not real money".

## Secrets

The blueprint marks every secret `sync: false`. Render asks for the value in the dashboard. Paste from the canonical `demo.env`. Do not commit that file, and do not add any `*_SECRET` variable to `kwanpass-web`.

`kwanpass-api`:

- `WEBHOOK_SECRET`
- `POOL_SECRET`
- `DRIVER_SECRET`
- `OPERATOR_SECRET`

`kwanpass-signer`:

- `WEBHOOK_SECRET` (the same value as the API)
- `ADMIN_SECRET`
- `ADMIN_TOKEN` (required before admin routes answer; leave it unset and those routes stay disabled)
- `POOL_SECRET`
- `VALIDATOR_SECRET`
- `DRIVER_SECRET`
- `OPERATOR_SECRET`

Contract ids do not need to be set. The published defaults are the canonical deployment in `docs/TESTNET.md`.

## Free-plan limits

`kwanpass-api` and `kwanpass-signer` are free web services. Render gives each workspace 750 free instance hours per calendar month, shared by those two while they are awake. A service with no requests for 15 minutes sleeps, and the next request takes about a minute to wake. Sleeping services do not consume hours. The static site does not use those hours. Leave the API and the signer idle when judges are not clicking through the demo. Local SQLite and the in-memory rate limits reset on sleep. The pool reserve still holds.

## Owner steps

### 1. Merge the hosting branch

Merge pull request 9 into `main`. The Blueprint reads `render.yaml` from the branch you select. Use `main` after that merge.

### 2. Create the Blueprint

1. Create an account at https://render.com . The free web service plan does not ask for a card.
2. In the dashboard, choose **New**, then **Blueprint**.
3. Connect GitHub and select `dr-winner/KwanPass`. The repository can stay private. Choose branch `main`.
4. Render reads `render.yaml`. Confirm `kwanpass-web` is a static site, and `kwanpass-api` and `kwanpass-signer` use the **Free** plan.
5. Paste the secret values listed above when Render prompts for them. Leave none of them empty.
6. Apply the Blueprint.

Wait until `kwanpass-api` and `kwanpass-signer` answer `/api/health` with `"network": "testnet"` and `"demo": true`.

### 3. Open the site

Open the `kwanpass-web` URL from the Render dashboard. The Testnet banner is on the landing page. Routes are `/commuter`, `/validator`, `/driver`, and `/ops`. A 50 KGHS sandbox top-up on a fresh card should show a Stellar Expert link. An amount above 100 KGHS should show the cap error and should not move the pool balance.

The first request to the API or the signer after a sleep can take about a minute. The static site itself stays up. Wait for the Render wake-up page to finish, then retry the click.

### 4. If a fromService value is empty

Render's public hostname reference is `RENDER_EXTERNAL_HOSTNAME`. If a Blueprint sync leaves one of these empty, set it on that service and save:

| Service | Key | Value |
|---|---|---|
| `kwanpass-web` | `VITE_API_URL` | public hostname of `kwanpass-api`, no scheme and no trailing slash |
| `kwanpass-web` | `VITE_SIGNER_URL` | public hostname of `kwanpass-signer` |
| `kwanpass-api` | `APP_ORIGINS` | public hostname of `kwanpass-web` |
| `kwanpass-signer` | `APP_ORIGINS` | public hostname of `kwanpass-web` |
| `kwanpass-signer` | `PAYMENT_API_HOST` | public hostname of `kwanpass-api` |

Then choose **Manual Deploy** on `kwanpass-web` so Vite bakes the two URLs into the bundle. Restart the API and the signer after changing `APP_ORIGINS`.

## Build the static bundle locally

```bash
pnpm --filter @kwanpass/web build
```

`apps/web/dist` is the publish directory. `dist/` stays untracked. Leave `VITE_API_URL` and `VITE_SIGNER_URL` unset for a local `pnpm dev` session. The Vite proxy covers `/api` and `/sandbox`.

## Still out of scope

Real cedis, a live MTN MoMo transfer, NFC validators, and a licensed SEP-24 anchor. The checkout on the public site is the same labelled sandbox as the local pitch.
