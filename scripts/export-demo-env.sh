#!/usr/bin/env bash
# Write the gitignored repo-root .env.
#   scripts/export-demo-env.sh                  # from the local Stellar CLI identities
#   scripts/export-demo-env.sh /path/to/demo.env
# A demo.env path also refreshes .env.testnet, the public app config, and the
# local Stellar identities. Secret values are never printed.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export STELLAR_CONFIG_DIR="${STELLAR_CONFIG_DIR:-$ROOT/.stellar-cli}"

if [[ $# -gt 0 ]]; then
  node "$ROOT/scripts/apply-demo-env.mjs" "$1"
  exit 0
fi

OUT="$ROOT/.env"

if ! command -v stellar >/dev/null 2>&1; then
  echo "stellar CLI is not on PATH." >&2
  exit 1
fi

secret_of() {
  stellar --config-dir "$STELLAR_CONFIG_DIR" keys secret "$1"
}

umask 077
WEBHOOK="$(openssl rand -hex 32)"
cat >"$OUT" <<EOF
ADMIN_SECRET=$(secret_of admin)
POOL_SECRET=$(secret_of pool)
VALIDATOR_SECRET=$(secret_of validator1)
DRIVER_SECRET=$(secret_of driver1)
OPERATOR_SECRET=$(secret_of operator1)
WEBHOOK_SECRET=$WEBHOOK
API_PORT=8788
PUBLIC_API_URL=http://127.0.0.1:8788
EOF
chmod 600 "$OUT"
echo "Wrote demo signing keys to .env"
