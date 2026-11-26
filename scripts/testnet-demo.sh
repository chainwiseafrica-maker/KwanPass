#!/usr/bin/env bash
# Top up card 1001, tap bus, tap train inside the discount window, pay a taxi, withdraw.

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
# shellcheck disable=SC1091
source "$ENV_FILE"
set +a

CARD=1001
# 100 GHS, enough for bus 5 + discounted train 4 + a short taxi.
TOP_UP=1000000000
# 200 metres, no waiting: 10 GHS + 0.6 GHS = 10.6 GHS = 106_000_000 stroops.
METRES=200
WAIT_SECS=0
TRIP_HASH="0101010101010101010101010101010101010101010101010101010101010101"

echo "top_up card $CARD by $TOP_UP stroops"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source pool \
  -- \
  top_up \
  --admin_or_relayer "$POOL" \
  --card "$CARD" \
  --amount "$TOP_UP"
TOPUP_TX="$LAST_HASH"

echo "bus tap (mode 1, flat 5 GHS)"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source validator1 \
  -- \
  tap \
  --validator "$VALIDATOR1" \
  --card "$CARD" \
  --mode 1 \
  --km 3
BUS_TX="$LAST_HASH"
BUS_CHARGED="$(printf '%s' "$LAST_OUT" | tr -d '"[:space:]')"

echo "train tap (mode 2, 8 GHS, 50% off inside 60 minutes of the bus tap)"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source validator1 \
  -- \
  tap \
  --validator "$VALIDATOR1" \
  --card "$CARD" \
  --mode 2 \
  --km 3
TRAIN_TX="$LAST_HASH"
TRAIN_CHARGED="$(printf '%s' "$LAST_OUT" | tr -d '"[:space:]')"

echo "taxi pay_trip ${METRES} metres, ${WAIT_SECS} seconds waiting"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$TAXI_TARIFF" \
  --source driver1 \
  -- \
  pay_trip \
  --driver "$DRIVER1" \
  --card "$CARD" \
  --version 1 \
  --mode 1 \
  --metres "$METRES" \
  --wait_secs "$WAIT_SECS" \
  --trip_hash "$TRIP_HASH"
TAXI_TX="$LAST_HASH"
TAXI_CHARGED="$(printf '%s' "$LAST_OUT" | tr -d '"[:space:]')"

read_pending() {
  local who="$1"
  local address="$2"
  run_stellar stellar contract invoke \
    --network "$STELLAR_NETWORK" \
    --id "$SETTLEMENT" \
    --source admin \
    --send no \
    -- \
    pending \
    --recipient "$address" >/dev/null
  printf '%s' "$LAST_OUT" | tr -d '"[:space:]'
}

DRIVER_PENDING="$(read_pending driver "$DRIVER1")"
OPERATOR_PENDING="$(read_pending operator "$OPERATOR1")"
UNION_PENDING="$(read_pending union "$UNION1")"
PLATFORM_PENDING="$(read_pending platform "$PLATFORM")"

echo "withdrawing accrued KGHS"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source driver1 \
  -- \
  withdraw \
  --recipient "$DRIVER1"
DRIVER_WITHDRAW_TX="$LAST_HASH"

run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source operator1 \
  -- \
  withdraw \
  --recipient "$OPERATOR1"
OPERATOR_WITHDRAW_TX="$LAST_HASH"

run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source union1 \
  -- \
  withdraw \
  --recipient "$UNION1"
UNION_WITHDRAW_TX="$LAST_HASH"

run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source platform \
  -- \
  withdraw \
  --recipient "$PLATFORM"
PLATFORM_WITHDRAW_TX="$LAST_HASH"

read_balance() {
  local address="$1"
  run_stellar stellar contract invoke \
    --network "$STELLAR_NETWORK" \
    --id "$KGHS_SAC" \
    --source admin \
    --send no \
    -- \
    balance \
    --id "$address" >/dev/null
  printf '%s' "$LAST_OUT" | tr -d '"[:space:]'
}

CARD_BALANCE="$(
  run_stellar stellar contract invoke \
    --network "$STELLAR_NETWORK" \
    --id "$FARE_ENGINE" \
    --source admin \
    --send no \
    -- \
    balance \
    --card "$CARD" >/dev/null
  printf '%s' "$LAST_OUT" | tr -d '"[:space:]'
)"
DRIVER_KGHS="$(read_balance "$DRIVER1")"
OPERATOR_KGHS="$(read_balance "$OPERATOR1")"
UNION_KGHS="$(read_balance "$UNION1")"
PLATFORM_KGHS="$(read_balance "$PLATFORM")"

echo
echo "card $CARD balance (stroops): $CARD_BALANCE"
echo "bus charged (stroops): $BUS_CHARGED  (full bus fare 50000000)"
echo "train charged (stroops): $TRAIN_CHARGED  (full train fare 80000000; 50% discount is 40000000)"
echo "taxi charged (stroops): $TAXI_CHARGED"
echo "pending before withdraw: driver $DRIVER_PENDING operator $OPERATOR_PENDING union $UNION_PENDING platform $PLATFORM_PENDING"
echo "KGHS after withdraw: driver $DRIVER_KGHS operator $OPERATOR_KGHS union $UNION_KGHS platform $PLATFORM_KGHS"
echo "top_up tx $TOPUP_TX $(explorer_tx "$TOPUP_TX")"
echo "bus tx $BUS_TX $(explorer_tx "$BUS_TX")"
echo "train tx $TRAIN_TX $(explorer_tx "$TRAIN_TX")"
echo "taxi tx $TAXI_TX $(explorer_tx "$TAXI_TX")"
echo "driver withdraw tx $DRIVER_WITHDRAW_TX $(explorer_tx "$DRIVER_WITHDRAW_TX")"
echo "operator withdraw tx $OPERATOR_WITHDRAW_TX $(explorer_tx "$OPERATOR_WITHDRAW_TX")"
echo "union withdraw tx $UNION_WITHDRAW_TX $(explorer_tx "$UNION_WITHDRAW_TX")"
echo "platform withdraw tx $PLATFORM_WITHDRAW_TX $(explorer_tx "$PLATFORM_WITHDRAW_TX")"
