#!/usr/bin/env bash
# Regenerate the TypeScript contract clients.
# The Stellar CLI command `stellar contract bindings typescript` is deprecated
# and emits clients for an older SDK. The supported generator ships with
# @stellar/stellar-sdk and is invoked here with --network testnet.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env.testnet"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE. Run scripts/testnet-setup.sh first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "$ENV_FILE"
set +a

SDK=(npx --yes @stellar/stellar-sdk@17.4.0)
OUT="$ROOT/packages/kwanpass-clients/generated"

"${SDK[@]}" generate --network testnet --contract-id "$FARE_ENGINE" --output-dir "$OUT/fare-engine" --contract-name FareEngine --overwrite
"${SDK[@]}" generate --network testnet --contract-id "$TAXI_TARIFF" --output-dir "$OUT/taxi-tariff" --contract-name TaxiTariff --overwrite
"${SDK[@]}" generate --network testnet --contract-id "$SETTLEMENT" --output-dir "$OUT/settlement" --contract-name Settlement --overwrite
echo "Bindings written under packages/kwanpass-clients/generated"
