#!/usr/bin/env bash
# Upgrade the deployed FareEngine in place to the wasm built from this tree.
# Run on the operator box only: it signs with the local `admin` identity
# (never shipped to a browser). Storage is kept; new DataKey variants are
# appended, so existing keys keep their encoding.
#   FARE_ENGINE=C... scripts/upgrade-fare-engine.sh
# Roll back: upload the previous wasm and call `upgrade` with its hash.
source "$(dirname "$0")/common.sh"
: "${FARE_ENGINE:?set FARE_ENGINE (C... id of the FareEngine to upgrade)}"
cd "$ROOT"
stellar contract build --package fare_engine >/dev/null
WASM="$ROOT/target/wasm32v1-none/release/fare_engine.wasm"
run_stellar stellar contract upload --wasm "$WASM" --source admin
HASH="$(printf '%s\n' "$LAST_OUT" | grep -Eo '[0-9a-f]{64}' | tail -1)"
echo "new wasm hash $HASH"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=yes -- \
  upgrade --admin "$(pub admin)" --new_wasm_hash "$HASH"
echo "upgraded $FARE_ENGINE"
