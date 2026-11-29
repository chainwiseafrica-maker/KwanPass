#!/usr/bin/env bash
# Credit cards 1001-1010 from the pool. Default 200 GHS (2_000_000_000 stroops).
# Prints transaction hashes only.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=common.sh
source "$ROOT/scripts/common.sh"

ENV_FILE="$ROOT/.env.testnet"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE. Run scripts/testnet-setup.sh first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

AMOUNT="${1:-2000000000}"
if [[ ! "$AMOUNT" =~ ^[0-9]+$ ]] || [[ "$AMOUNT" -le 0 ]]; then
  echo "amount must be a positive integer number of stroops" >&2
  exit 1
fi

for card in $(seq 1001 1010); do
  echo "top_up_ref card $card by $AMOUNT stroops"
  run_stellar stellar contract invoke \
    --network "$STELLAR_NETWORK" \
    --source pool \
    --id "$FARE_ENGINE" \
    -- \
    top_up_ref \
    --payer "$POOL" \
    --card "$card" \
    --amount "$AMOUNT" \
    --payment_ref "$(payment_ref_for "1${card}${AMOUNT}")"
  echo "card $card tx $LAST_HASH"
done
