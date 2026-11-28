#!/usr/bin/env bash
# Render: KwanPass anchor business server (SEP-24 interactive page + Paystack webhook).
# PLATFORM_HOST is the Anchor Platform service's private hostname (Platform API on 8085).
set -euo pipefail
cd "$(dirname "$0")/.."
command -v pnpm >/dev/null 2>&1 || { corepack enable; corepack prepare pnpm@10.33.4 --activate; }
export ANCHOR_PORT="${PORT:-10000}" ANCHOR_HOST=0.0.0.0
export PLATFORM_API_URL="${PLATFORM_API_URL:-http://${PLATFORM_HOST:?}:8085}"
export BUSINESS_PUBLIC_URL="${BUSINESS_PUBLIC_URL:-https://${RENDER_EXTERNAL_HOSTNAME:?}}"
mkdir -p "$(dirname "${ANCHOR_DB:-data/anchor.sqlite}")"
exec pnpm --dir services/anchor start
