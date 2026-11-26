#!/usr/bin/env bash
# Start the demo signer from a host that injects PORT, HOST, and secrets.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v pnpm >/dev/null 2>&1; then
  corepack enable
  corepack prepare pnpm@10.33.4 --activate
fi
exec pnpm --dir apps/web start:signer
