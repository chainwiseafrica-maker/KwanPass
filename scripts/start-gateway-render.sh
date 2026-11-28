#!/usr/bin/env bash
# Render: KwanPass gateway (fee-sponsoring relay via OpenZeppelin Channels, card bind,
# SEP-24 wallet client, pool watcher). WEB_HOSTS: comma-separated bare hostnames.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v pnpm >/dev/null 2>&1 || { corepack enable; corepack prepare pnpm@10.33.4 --activate; }
origins=""
IFS=',' read -ra hosts <<< "${WEB_HOSTS:-}"
for h in "${hosts[@]}"; do h="${h#https://}"; [ -n "$h" ] && origins="${origins:+$origins,}https://${h%/}"; done
export ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-$origins}" HOST=0.0.0.0
mkdir -p "$(dirname "${WATCHER_STATE:-data/pool-watcher.json}")"
exec pnpm --dir services/gateway start
