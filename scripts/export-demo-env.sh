#!/usr/bin/env bash
# Copy Testnet demo seeds into .env. The file is gitignored. Nothing is printed.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export STELLAR_CONFIG_DIR="${STELLAR_CONFIG_DIR:-$ROOT/.stellar-cli}"
OUT="$ROOT/.env"

if ! command -v stellar >/dev/null 2>&1; then
  echo "stellar CLI is not on PATH." >&2
  exit 1
fi

secret_of() {
  stellar --config-dir "$STELLAR_CONFIG_DIR" keys secret "$1"
}

umask 077
cat >"$OUT" <<EOF
ADMIN_SECRET=$(secret_of admin)
POOL_SECRET=$(secret_of pool)
VALIDATOR_SECRET=$(secret_of validator1)
DRIVER_SECRET=$(secret_of driver1)
OPERATOR_SECRET=$(secret_of operator1)
EOF
chmod 600 "$OUT"
echo "Wrote demo signing keys to .env"
