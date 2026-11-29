#!/usr/bin/env bash
# Top up demo cards 1001-1040 from the pool so a rider can pay a bus and a
# discounted train. Default 20 KGHS (200_000_000 stroops) each.
# This moves pool KGHS on Stellar Testnet. It exits unless STELLAR_NETWORK
# is testnet. Do not run it against mainnet or a funded production pool.
# Prints transaction hashes only. It does not print secret keys.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=common.sh
source "$ROOT/scripts/common.sh"

if [[ "${STELLAR_NETWORK}" != "testnet" ]]; then
  echo "refusing to refill cards: STELLAR_NETWORK must be testnet (got ${STELLAR_NETWORK})" >&2
  exit 1
fi

ENV_FILE="$ROOT/.env.testnet"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE. Run scripts/testnet-setup.sh first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

AMOUNT="${1:-200000000}"
if [[ ! "$AMOUNT" =~ ^[0-9]+$ ]] || [[ "$AMOUNT" -le 0 ]]; then
  echo "amount must be a positive integer number of stroops" >&2
  exit 1
fi

for card in $(seq 1001 1040); do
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
    --payment_ref "$(payment_ref_for "2${card}${AMOUNT}")"
  echo "card $card tx ${LAST_HASH:-pending}"
done
