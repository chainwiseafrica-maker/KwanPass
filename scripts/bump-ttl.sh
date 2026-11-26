#!/usr/bin/env bash
# Submit read calls so instance storage is extended.
# FareEngine, TaxiTariff, and Settlement bump their instance TTL on every call,
# including reads. The bump is seven days. Run this on 2 December 2026 so the
# canonical deployment is still live for the 4–5 December pitch.
# Prints transaction hashes only.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=common.sh
source "$ROOT/scripts/common.sh"

ENV_FILE="$ROOT/.env.testnet"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE. Run scripts/export-demo-env.sh with the canonical demo.env." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

echo "extending FareEngine instance TTL"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --source pool \
  --id "$FARE_ENGINE" \
  -- \
  balance \
  --card 1001

echo "extending TaxiTariff instance TTL"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --source pool \
  --id "$TAXI_TARIFF" \
  -- \
  quote \
  --version 1 \
  --mode 1 \
  --metres 3200 \
  --wait_secs 240

echo "extending Settlement instance TTL"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --source pool \
  --id "$SETTLEMENT" \
  -- \
  pending \
  --recipient "$DRIVER1"

echo "instance TTL bumped"
