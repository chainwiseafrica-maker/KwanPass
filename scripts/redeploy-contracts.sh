#!/usr/bin/env bash
# Redeploy Settlement, FareEngine, and TaxiTariff against the existing KGHS
# SAC and identities in .env.testnet. Prints public contract ids and tx hashes.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=common.sh
source "$ROOT/scripts/common.sh"

ENV_FILE="$ROOT/.env.testnet"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "$ENV_FILE"
set +a

WASM="$ROOT/target/wasm32v1-none/release"
for crate in fare_engine settlement taxi_tariff; do
  if [[ ! -f "$WASM/$crate.wasm" ]]; then
    echo "missing $WASM/$crate.wasm. Run: stellar contract build" >&2
    exit 1
  fi
done

for name in ADMIN ISSUER POOL VALIDATOR1 OPERATOR1 DRIVER1 UNION1 PLATFORM KGHS_SAC; do
  if [[ -z "${!name:-}" ]]; then
    echo "missing $name in $ENV_FILE" >&2
    exit 1
  fi
done

CFG_JSON='{ "bus_fare": "50000000", "daily_cap": "200000000", "discount_bps": 5000, "train_fare": "80000000", "window_secs": 3600 }'

echo "deploying settlement"
run_stellar stellar contract deploy \
  --network "$STELLAR_NETWORK" \
  --source admin \
  --wasm "$WASM/settlement.wasm" \
  -- \
  --admin "$ADMIN" \
  --kghs_sac "$KGHS_SAC" \
  --platform_addr "$PLATFORM"
SETTLEMENT="$(printf '%s' "$LAST_OUT" | tr -d '[:space:]')"
SETTLEMENT_TX="$LAST_HASH"

echo "deploying fare engine"
run_stellar stellar contract deploy \
  --network "$STELLAR_NETWORK" \
  --source admin \
  --wasm "$WASM/fare_engine.wasm" \
  -- \
  --admin "$ADMIN" \
  --kghs_sac "$KGHS_SAC" \
  --settlement_contract "$SETTLEMENT" \
  --cfg "$CFG_JSON"
FARE_ENGINE="$(printf '%s' "$LAST_OUT" | tr -d '[:space:]')"
FARE_TX="$LAST_HASH"

echo "deploying taxi tariff"
run_stellar stellar contract deploy \
  --network "$STELLAR_NETWORK" \
  --source admin \
  --wasm "$WASM/taxi_tariff.wasm" \
  -- \
  --admin "$ADMIN" \
  --fare_engine "$FARE_ENGINE" \
  --settlement "$SETTLEMENT"
TAXI_TARIFF="$(printf '%s' "$LAST_OUT" | tr -d '[:space:]')"
TAXI_TX="$LAST_HASH"

echo "linking contracts"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source admin \
  -- \
  set_callers \
  --admin "$ADMIN" \
  --fare_engine "$FARE_ENGINE" \
  --taxi_tariff "$TAXI_TARIFF"
CALLERS_TX="$LAST_HASH"

run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source admin \
  -- \
  set_union \
  --admin "$ADMIN" \
  --union_addr "$UNION1"
UNION_TX="$LAST_HASH"

run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source admin \
  -- \
  set_taxi_tariff \
  --admin "$ADMIN" \
  --taxi_tariff "$TAXI_TARIFF"
LINK_TX="$LAST_HASH"

echo "setting bus/train and taxi splits"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source admin \
  -- \
  set_split \
  --admin "$ADMIN" \
  --operator "$OPERATOR1" \
  --operator_bps 9000 \
  --driver_bps 0 \
  --union_bps 100 \
  --platform_bps 150
BUS_SPLIT_TX="$LAST_HASH"

run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source admin \
  -- \
  set_split \
  --admin "$ADMIN" \
  --operator "$DRIVER1" \
  --operator_bps 0 \
  --driver_bps 9750 \
  --union_bps 100 \
  --platform_bps 150
TAXI_SPLIT_TX="$LAST_HASH"

run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$TAXI_TARIFF" \
  --source admin \
  -- \
  set_operator \
  --admin "$ADMIN" \
  --operator "$DRIVER1"
OPERATOR_TX="$LAST_HASH"

echo "registering validator1"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source admin \
  -- \
  register_validator \
  --admin "$ADMIN" \
  --validator "$VALIDATOR1" \
  --operator "$OPERATOR1" \
  --active true
VALIDATOR_TX="$LAST_HASH"

echo "setting taxi tariff version 1 mode 1"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$TAXI_TARIFF" \
  --source admin \
  -- \
  set_tariff \
  --admin "$ADMIN" \
  --version 1 \
  --mode 1 \
  --base 100000000 \
  --per_km 30000000 \
  --per_min_wait 5000000
TARIFF_TX="$LAST_HASH"

# Keep the account and KGHS lines. Replace the contract ids and this deploy's txs.
tmp="$(mktemp)"
awk -v settlement="$SETTLEMENT" -v fare="$FARE_ENGINE" -v taxi="$TAXI_TARIFF" \
  -v settlement_tx="$SETTLEMENT_TX" -v fare_tx="$FARE_TX" -v taxi_tx="$TAXI_TX" \
  -v callers_tx="$CALLERS_TX" -v union_tx="$UNION_TX" -v link_tx="$LINK_TX" \
  -v bus_tx="$BUS_SPLIT_TX" -v taxi_split_tx="$TAXI_SPLIT_TX" \
  -v operator_tx="$OPERATOR_TX" -v validator_tx="$VALIDATOR_TX" -v tariff_tx="$TARIFF_TX" '
  BEGIN { seen["SETTLEMENT"]=0 }
  $0 ~ /^(SETTLEMENT|FARE_ENGINE|TAXI_TARIFF|SETTLEMENT_TX|FARE_TX|TAXI_TX|CALLERS_TX|UNION_TX|LINK_TX|BUS_SPLIT_TX|TAXI_SPLIT_TX|OPERATOR_TX|VALIDATOR_TX|TARIFF_TX)=/ { next }
  { print }
  END {
    print "SETTLEMENT=" settlement
    print "FARE_ENGINE=" fare
    print "TAXI_TARIFF=" taxi
    print "SETTLEMENT_TX=" settlement_tx
    print "FARE_TX=" fare_tx
    print "TAXI_TX=" taxi_tx
    print "CALLERS_TX=" callers_tx
    print "UNION_TX=" union_tx
    print "LINK_TX=" link_tx
    print "BUS_SPLIT_TX=" bus_tx
    print "TAXI_SPLIT_TX=" taxi_split_tx
    print "OPERATOR_TX=" operator_tx
    print "VALIDATOR_TX=" validator_tx
    print "TARIFF_TX=" tariff_tx
  }
' "$ENV_FILE" >"$tmp"
mv "$tmp" "$ENV_FILE"
chmod 600 "$ENV_FILE"

echo
echo "SETTLEMENT=$SETTLEMENT"
echo "FARE_ENGINE=$FARE_ENGINE"
echo "TAXI_TARIFF=$TAXI_TARIFF"
echo "settlement tx $SETTLEMENT_TX"
echo "fare engine tx $FARE_TX"
echo "taxi tariff tx $TAXI_TX"
echo "bus split tx $BUS_SPLIT_TX"
echo "taxi split tx $TAXI_SPLIT_TX"
