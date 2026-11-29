#!/usr/bin/env bash
# Shared Testnet helpers for setup and demo. No secret keys are printed.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export STELLAR_CONFIG_DIR="${STELLAR_CONFIG_DIR:-$ROOT/.stellar-cli}"
export STELLAR_NETWORK="${STELLAR_NETWORK:-testnet}"

if ! command -v stellar >/dev/null 2>&1; then
  echo "stellar CLI is not on PATH. Install Stellar CLI 30.0.1 and retry." >&2
  exit 1
fi

STELLAR_BIN="$(command -v stellar)"
stellar() {
  "$STELLAR_BIN" --config-dir "$STELLAR_CONFIG_DIR" "$@"
}

mkdir -p "$STELLAR_CONFIG_DIR"
chmod 700 "$STELLAR_CONFIG_DIR"

LAST_OUT=""
LAST_HASH=""

# Run a Stellar CLI command. Prints the command's stdout.
# Sets LAST_HASH from "Signing transaction: <hash>" when the command submits.
run_stellar() {
  local log
  log="$(mktemp)"
  set +e
  LAST_OUT="$("$@" 2>"$log")"
  local status=$?
  set -e
  cat "$log" >&2
  LAST_HASH="$(grep -Eo 'Signing transaction: [0-9a-fA-F]{64}' "$log" | awk '{print $3}' | tail -1 || true)"
  rm -f "$log"
  if [[ $status -ne 0 ]]; then
    echo "stellar command failed ($status): $*" >&2
    exit "$status"
  fi
  if [[ -n "$LAST_HASH" ]]; then
    echo "tx $LAST_HASH"
  fi
  if [[ -n "$LAST_OUT" ]]; then
    printf '%s\n' "$LAST_OUT"
  fi
}

pub() {
  stellar keys public-key "$1"
}

# Friendbot returns an error once an account already exists. A brand-new key must fund.
fund_if_needed() {
  local name="$1"
  local created=0
  if ! stellar keys public-key "$name" >/dev/null 2>&1; then
    echo "creating identity $name"
    stellar keys generate "$name" --network "$STELLAR_NETWORK"
    created=1
  else
    echo "identity $name already exists"
  fi
  echo "funding $name on Testnet"
  if ! stellar keys fund "$name" --network "$STELLAR_NETWORK"; then
    if [[ "$created" -eq 1 ]]; then
      echo "friendbot could not fund new account $name. Testnet or friendbot is unreachable." >&2
      exit 1
    fi
    echo "friendbot skipped $name (account may already be funded)" >&2
  fi
}

explorer_tx() {
  printf 'https://stellar.expert/explorer/testnet/tx/%s\n' "$1"
}

explorer_contract() {
  printf 'https://stellar.expert/explorer/testnet/contract/%s\n' "$1"
}

# 32-byte payment ref, unique per card and amount, as hex for top_up_ref.
payment_ref_for() {
  python3 -c 'import sys; print(int(sys.argv[1]).to_bytes(32, "big").hex())' "$1"
}

# tap_seq returns a JSON object. The charged field is the stroops taken.
charged_of() {
  python3 -c 'import json,sys; print(json.loads(sys.stdin.read())["charged"])'
}
