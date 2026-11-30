# Web app rules

The PWA is `apps/web`. There is no `frontend/` directory. Stack: React 19, Vite 7, React Router 7, Vitest, ESLint. Chain calls go through `@kwanpass/clients` and `@stellar/stellar-sdk` 17.4.0.

## Who signs

The passkey path is `smart-account-kit` 0.11.0 (`apps/web/src/passkey.ts`). The browser never holds a funded seed. Fees go through the gateway relay.

`apps/web/src/wallet.ts` loads `@creit.tech/stellar-wallets-kit` 2.8.0 on first connect, with `defaultModules()` and `Networks.TESTNET`. That kit is the Freighter / other-wallet path. It is not the primary path. Do not initialize it on pages that only read the ledger.

Validator taps use the per-phone device key (`apps/web/src/device-key.ts`) and `sponsoredInvoke`. The gateway allowlist is the source of which functions get a fee. Do not send `bind_tap`, `upgrade`, `set_cfg`, or a raw SAC transfer through the relay.

## Routes

`/`, `/start`, `/card`, `/card/trips`, `/wallet`, `/staff`, `/validator`, `/driver`, `/ops`, `/ops/settlement`, `/ops/cards`, `/ops/system`. `/` is a locked hero: How it works is an overlay; Menu (`/?menu=1`) is a side drawer for Fares, drive, validate, and operate. Fares also opens as `/?fares=1`. `/fares` redirects there. `/commuter` redirects to `/card`. Public pages use a Menu header link (and Get your card only when not already on `/` or `/start`). There is no footer link map — only a quiet Testnet mark off home. The rider bar is Card, Trips, and Wallet. Staff jobs also start at `/staff`. Contract links live on `/ops/system`. Receipts keep a short hash and a Stellar Expert link.

Balances, history, taps, top-ups, taxi charges, and withdraws read or submit Stellar Testnet. The home fan is a designed card for Ama Mensah. The rider card shows the ledger balance. Its tier defaults to Silver. `localStorage` key `kwanpass-demo-card` only remembers which card id the open tabs share. It is not a balance. Top-up lives on `/card`. `/wallet` links there.

`pay_trip` is called from the driver page. Request rider approval opens a QR/link to `/card/taxi`. The rider signs `authorize_tap` with their own passkey after checking the driver and estimate. The current grant permits one debit; it does not bind a maximum fare or a short expiry. Show that limitation before signing. A scanned QR is not authorization.

## UI states

A change to a submit button also covers:

- Passkey unsupported (`passkeySupported()` is false). Say which browsers work.
- Gateway missing (`gatewayEnabled` / passkey banner). Do not send the user to a wallet install for a passkey failure.
- Rejected or cancelled signature. Passkey cancel returns null from `signInWithPasskey`. Other failures go through `explainError`. Do not show a raw XDR dump.
- Pending. Commuter top-up uses `idle | pending | confirmed` plus `WakeNotice`. Validator offline rows stay `pending` in the outbox. Driver and withdraw show the in-flight label on the button.
- Wrong network. The kit is pinned to Testnet. Do not add a mainnet switch.

Transaction hashes use `TxLink` / `explorerTx` (Stellar Expert, testnet). Contract ids in the Network sheet use `explorerContract`.

## Copy and money

Fares and card balances are GHS. Wallet, top-up, and transaction details say KGHS where the existing pages already do. Format with the helpers in `apps/web/src/display.ts` and `@kwanpass/clients`. Do not divide by 10^7 in a component with a handwritten float.

## Checks

`pnpm --dir apps/web exec eslint src`, `pnpm --filter @kwanpass/web test`, and the Vite build are inside `pnpm check`. `pnpm check:e2e` exits 1 on purpose. Playwright scripts under `apps/web/scripts/` need Google Chrome and Testnet. See `tests/README.md` and `.cursor/skills/browser-testing/SKILL.md`.
