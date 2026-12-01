status: done

# 03 — Docs match the code

## goal

A new agent can read the docs and see the passkey wallet, the gateway relay, and SEP-24 with Paystack test mode. A check fails if the removed payment service or the removed FareEngine entry points reappear outside the archive and this folder.

## output

One pull request into `main`. The stale banners come off only on pages you rewrote. `pnpm check` includes the new doc check and is green.

## scope

`docs/ACCEPTANCE.md`, `docs/DEMO_SCRIPT.md`, `docs/SECURITY.md`, `docs/DECISIONS.md`, `docs/TESTNET.md`, `docs/HOSTING.md`, `docs/STELLAR-INTEGRATIONS.md`, `PLAN.md` (banner or an archived §6, so the §5 cut-lines and §7 checklist stay), `README.md` only if a sentence is false, `package.json` (add the doc check to the `check` script without removing a step), `tests/README.md`, `PROGRESS.md`. You may move a rewritten page's old text to `docs/archive/`. You may add `scripts/check-docs.mjs`.

## never

Do not change product code to match a stale doc. The code wins. Do not delete `PLAN.md` §5 or §7. Do not edit `docs/contracts/` in a way that hides the strings this check is supposed to find. This folder is excluded from the scan on purpose.

## done_when

1. Rewrite or archive the pages above so they describe the current flow: passkey smart account, `bind_card`, SEP-24 deposit and withdraw, Paystack test mode with no real cedis, relay allowlist, `top_up_ref`, `tap_seq`, `tap_batch`, cap remainder then a free tap, taxi grant via `authorize_tap` or `bind_tap`, and `upgrade` present and admin-only. `docs/DEMO_SCRIPT.md` must not send the reader to a sandbox frame or to a control called Demo Control. The dock button is labelled Network (`apps/web/src/pages/DemoControl.tsx`); the sheet is Network status. The validator button is still labelled Charge tap. That page is the two-minute script. Contract `05` may replace it again. Leave it accurate if you touch it.

2. Add a check and run it while the stale sentences are still present. It must exit non-zero. Paste that output. Then make it pass. Suggested command, fail when `rg` finds a match (ripgrep exits 0 on a match):

   ```bash
   rg -n --pcre2 -e 'services/api' -e 'top_up\(' -e '(?<![_A-Za-z])tap\(' \
     README.md PLAN.md docs \
     -g '!docs/archive/**' -g '!docs/contracts/**' -g '!docs/harness-log.md'
   ```

   `top_up_ref(` and `tap_seq(` do not match. `docs/harness-log.md` names the old failure and stays excluded. Wire the check into `pnpm check` after the existing steps, still fail-fast. On 29 Nov 2026 the scan hits, among other lines, `docs/ACCEPTANCE.md`, `docs/TESTNET.md`, `docs/STELLAR-INTEGRATIONS.md`, `docs/DECISIONS.md`, and `PLAN.md`.

3. `docs/SECURITY.md` no longer says the contracts have no upgrade entry point. `upgrade_is_admin_only` remains the code sensor. The doc sensor is the scan above plus a sentence you can grep for: `upgrade is admin-only`.

## sensors

The `rg` command, red then green. `pnpm check`.

## status

todo
