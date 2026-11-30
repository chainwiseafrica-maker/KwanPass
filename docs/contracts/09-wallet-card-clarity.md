status: done

# 09 — Make wallet vs card obvious

## goal

A rider can tell that the wallet signs in and owns the card, and the card is for balance, top-up, and tap — without merging the two pages.

## scope

`apps/web/src/pages/Wallet.tsx`, `apps/web/src/pages/Commuter.tsx`, `apps/web/src/polish-copy.test.tsx`, `apps/web/src/pages/card-empty.test.tsx`, this file, and `PROGRESS.md`.

## never

No route merge, no contract changes, no secrets, no redeploy unless the lead gates it.

## done_when

Tests prove the wallet and card pages name ownership vs tap/top-up, and empty states point to the missing half (get a card / link a passkey). `pnpm check` passes.
