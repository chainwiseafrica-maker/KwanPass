#!/usr/bin/env bash
# Create Testnet identities, issue KGHS, deploy the three contracts, and link them.
# Writes public ids to .env.testnet. Secret keys stay in .stellar/.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=common.sh
source "$ROOT/scripts/common.sh"

WASM="$ROOT/target/wasm32v1-none/release"
for crate in fare_engine settlement taxi_tariff; do
  if [[ ! -f "$WASM/$crate.wasm" ]]; then
    echo "missing $WASM/$crate.wasm. Run: stellar contract build" >&2
    exit 1
  fi
done

NAMES=(admin issuer pool validator1 operator1 driver1 union1 platform)
for name in "${NAMES[@]}"; do
  fund_if_needed "$name"
  sleep 1
done

ADMIN="$(pub admin)"
ISSUER="$(pub issuer)"
POOL="$(pub pool)"
VALIDATOR1="$(pub validator1)"
OPERATOR1="$(pub operator1)"
DRIVER1="$(pub driver1)"
UNION1="$(pub union1)"
PLATFORM="$(pub platform)"
ASSET="KGHS:${ISSUER}"

echo "opening KGHS trustlines"
for account in pool operator1 driver1 union1 platform; do
  run_stellar stellar tx new change-trust \
    --network "$STELLAR_NETWORK" \
    --source "$account" \
    --line "$ASSET"
done

echo "issuing KGHS to the pool"
# 10,000,000 KGHS, in stroops (7 decimals).
run_stellar stellar tx new payment \
  --network "$STELLAR_NETWORK" \
  --source issuer \
  --destination "$POOL" \
  --asset "$ASSET" \
  --amount 100000000000000
ISSUE_TX="$LAST_HASH"

echo "deploying the KGHS Stellar Asset Contract"
run_stellar stellar contract asset deploy \
  --network "$STELLAR_NETWORK" \
  --source issuer \
  --asset "$ASSET"
KGHS_SAC="$(printf '%s' "$LAST_OUT" | tr -d '[:space:]')"
SAC_TX="$LAST_HASH"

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

ENV_FILE="$ROOT/.env.testnet"
cat >"$ENV_FILE" <<EOF
ADMIN=$ADMIN
ISSUER=$ISSUER
POOL=$POOL
VALIDATOR1=$VALIDATOR1
OPERATOR1=$OPERATOR1
DRIVER1=$DRIVER1
UNION1=$UNION1
PLATFORM=$PLATFORM
KGHS_ASSET=$ASSET
KGHS_SAC=$KGHS_SAC
SETTLEMENT=$SETTLEMENT
FARE_ENGINE=$FARE_ENGINE
TAXI_TARIFF=$TAXI_TARIFF
ISSUE_TX=$ISSUE_TX
SAC_TX=$SAC_TX
SETTLEMENT_TX=$SETTLEMENT_TX
FARE_TX=$FARE_TX
TAXI_TX=$TAXI_TX
CALLERS_TX=$CALLERS_TX
UNION_TX=$UNION_TX
LINK_TX=$LINK_TX
BUS_SPLIT_TX=$BUS_SPLIT_TX
TAXI_SPLIT_TX=$TAXI_SPLIT_TX
OPERATOR_TX=$OPERATOR_TX
VALIDATOR_TX=$VALIDATOR_TX
TARIFF_TX=$TARIFF_TX
EOF
chmod 600 "$ENV_FILE"

echo
echo "Testnet ids written to $ENV_FILE"
echo "ADMIN=$ADMIN"
echo "ISSUER=$ISSUER"
echo "POOL=$POOL"
echo "VALIDATOR1=$VALIDATOR1"
echo "OPERATOR1=$OPERATOR1"
echo "DRIVER1=$DRIVER1"
echo "UNION1=$UNION1"
echo "PLATFORM=$PLATFORM"
echo "KGHS_ASSET=$ASSET"
echo "KGHS_SAC=$KGHS_SAC"
echo "SETTLEMENT=$SETTLEMENT"
echo "FARE_ENGINE=$FARE_ENGINE"
echo "TAXI_TARIFF=$TAXI_TARIFF"
echo "issue tx $ISSUE_TX"
echo "sac tx $SAC_TX"
echo "settlement tx $SETTLEMENT_TX"
echo "fare engine tx $FARE_TX"
echo "taxi tariff tx $TAXI_TX"
echo "KGHS SAC $(explorer_contract "$KGHS_SAC")"
echo "settlement $(explorer_contract "$SETTLEMENT")"
echo "fare engine $(explorer_contract "$FARE_ENGINE")"
echo "taxi tariff $(explorer_contract "$TAXI_TARIFF")"
