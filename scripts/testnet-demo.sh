#!/usr/bin/env bash
# Top up card 1001, tap bus, tap train inside the discount window, pay a taxi, withdraw.
# Exits non-zero when a fare, balance, or payout does not match the contract rules.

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
BUS_FARE=50000000
TRAIN_FARE=40000000
TAXI_FARE=106000000

expect_eq() {
  local name="$1" got="$2" want="$3"
  if [[ "$got" != "$want" ]]; then
    echo "mismatch $name: got $got want $want" >&2
    exit 1
  fi
}

read_pending() {
  local address="$1"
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

read_kghs() {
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

read_card() {
  run_stellar stellar contract invoke \
    --network "$STELLAR_NETWORK" \
    --id "$FARE_ENGINE" \
    --source admin \
    --send no \
    -- \
    balance \
    --card "$CARD" >/dev/null
  printf '%s' "$LAST_OUT" | tr -d '"[:space:]'
}

CARD_BEFORE="$(read_card)"
DRIVER_PENDING_BEFORE="$(read_pending "$DRIVER1")"
OPERATOR_PENDING_BEFORE="$(read_pending "$OPERATOR1")"
UNION_PENDING_BEFORE="$(read_pending "$UNION1")"
PLATFORM_PENDING_BEFORE="$(read_pending "$PLATFORM")"

echo "top_up_ref card $CARD by $TOP_UP stroops"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source pool \
  -- \
  top_up_ref \
  --payer "$POOL" \
  --card "$CARD" \
  --amount "$TOP_UP" \
  --payment_ref "$(payment_ref_for "$CARD$TOP_UP")"
TOPUP_TX="$LAST_HASH"

echo "bus tap_seq (mode 1, flat 5 GHS)"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source validator1 \
  -- \
  tap_seq \
  --validator "$VALIDATOR1" \
  --card "$CARD" \
  --mode 1 \
  --km 3 \
  --client_seq 1
BUS_TX="$LAST_HASH"
BUS_CHARGED="$(printf '%s' "$LAST_OUT" | charged_of)"

echo "train tap_seq (mode 2, 8 GHS, 50% off inside 60 minutes of the bus tap)"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source validator1 \
  -- \
  tap_seq \
  --validator "$VALIDATOR1" \
  --card "$CARD" \
  --mode 2 \
  --km 3 \
  --client_seq 2
TRAIN_TX="$LAST_HASH"
TRAIN_CHARGED="$(printf '%s' "$LAST_OUT" | charged_of)"

echo "bind card $CARD to a rider and authorize driver1 for this trip"
fund_if_needed rider1
RIDER1="$(pub rider1)"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source admin \
  -- \
  bind_card \
  --admin "$ADMIN" \
  --card "$CARD" \
  --owner "$RIDER1"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$TAXI_TARIFF" \
  --source rider1 \
  -- \
  authorize_tap \
  --holder "$RIDER1" \
  --card "$CARD" \
  --driver "$DRIVER1"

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

CARD_AFTER="$(read_card)"
DRIVER_PENDING="$(read_pending "$DRIVER1")"
OPERATOR_PENDING="$(read_pending "$OPERATOR1")"
UNION_PENDING="$(read_pending "$UNION1")"
PLATFORM_PENDING="$(read_pending "$PLATFORM")"

expect_eq bus_fare "$BUS_CHARGED" "$BUS_FARE"
expect_eq train_fare "$TRAIN_CHARGED" "$TRAIN_FARE"
expect_eq taxi_fare "$TAXI_CHARGED" "$TAXI_FARE"
expect_eq card_balance "$CARD_AFTER" "$((CARD_BEFORE + TOP_UP - BUS_FARE - TRAIN_FARE - TAXI_FARE))"

BUS_TRAIN=$((BUS_FARE + TRAIN_FARE))
# Bus/train weights are 9000/0/100/150. The unpaid 750 bps land on the operator.
EXPECT_OPERATOR=$((BUS_TRAIN - BUS_TRAIN * 100 / 10000 - BUS_TRAIN * 150 / 10000))
# Taxi weights are 0/9750/100/150. The driver leg is the driver payout.
EXPECT_DRIVER=$((TAXI_FARE * 9750 / 10000))
EXPECT_UNION=$((BUS_TRAIN * 100 / 10000 + TAXI_FARE * 100 / 10000))
EXPECT_PLATFORM=$((BUS_TRAIN * 150 / 10000 + TAXI_FARE * 150 / 10000))

expect_eq operator_payout "$((OPERATOR_PENDING - OPERATOR_PENDING_BEFORE))" "$EXPECT_OPERATOR"
expect_eq driver_payout "$((DRIVER_PENDING - DRIVER_PENDING_BEFORE))" "$EXPECT_DRIVER"
expect_eq union_payout "$((UNION_PENDING - UNION_PENDING_BEFORE))" "$EXPECT_UNION"
expect_eq platform_payout "$((PLATFORM_PENDING - PLATFORM_PENDING_BEFORE))" "$EXPECT_PLATFORM"
expect_eq payout_sum "$((EXPECT_OPERATOR + EXPECT_DRIVER + EXPECT_UNION + EXPECT_PLATFORM))" "$((BUS_FARE + TRAIN_FARE + TAXI_FARE))"

withdraw_party() {
  local source="$1"
  local address="$2"
  local pending="$3"
  local kghs_before tx paid kghs_after
  kghs_before="$(read_kghs "$address")"
  run_stellar stellar contract invoke \
    --network "$STELLAR_NETWORK" \
    --id "$SETTLEMENT" \
    --source "$source" \
    -- \
    withdraw \
    --recipient "$address" >/dev/null
  tx="$LAST_HASH"
  paid="$(printf '%s' "$LAST_OUT" | tr -d '"[:space:]')"
  kghs_after="$(read_kghs "$address")"
  expect_eq "${source}_withdraw" "$paid" "$pending"
  expect_eq "${source}_kghs" "$((kghs_after - kghs_before))" "$paid"
  printf '%s' "$tx"
}

echo "withdrawing accrued KGHS"
DRIVER_WITHDRAW_TX="$(withdraw_party driver1 "$DRIVER1" "$DRIVER_PENDING")"
OPERATOR_WITHDRAW_TX="$(withdraw_party operator1 "$OPERATOR1" "$OPERATOR_PENDING")"
UNION_WITHDRAW_TX="$(withdraw_party union1 "$UNION1" "$UNION_PENDING")"
PLATFORM_WITHDRAW_TX="$(withdraw_party platform "$PLATFORM" "$PLATFORM_PENDING")"

echo
echo "card $CARD balance (stroops): $CARD_AFTER"
echo "bus charged (stroops): $BUS_CHARGED"
echo "train charged (stroops): $TRAIN_CHARGED"
echo "taxi charged (stroops): $TAXI_CHARGED"
echo "payout deltas: driver $EXPECT_DRIVER operator $EXPECT_OPERATOR union $EXPECT_UNION platform $EXPECT_PLATFORM"
echo "top_up tx $TOPUP_TX $(explorer_tx "$TOPUP_TX")"
echo "bus tx $BUS_TX $(explorer_tx "$BUS_TX")"
echo "train tx $TRAIN_TX $(explorer_tx "$TRAIN_TX")"
echo "taxi tx $TAXI_TX $(explorer_tx "$TAXI_TX")"
echo "driver withdraw tx $DRIVER_WITHDRAW_TX $(explorer_tx "$DRIVER_WITHDRAW_TX")"
echo "operator withdraw tx $OPERATOR_WITHDRAW_TX $(explorer_tx "$OPERATOR_WITHDRAW_TX")"
echo "union withdraw tx $UNION_WITHDRAW_TX $(explorer_tx "$UNION_WITHDRAW_TX")"
echo "platform withdraw tx $PLATFORM_WITHDRAW_TX $(explorer_tx "$PLATFORM_WITHDRAW_TX")"
echo "demo assertions passed"

echo "stranger pay_trip must not debit card $CARD"
fund_if_needed stranger1
STRANGER="$(pub stranger1)"
STRANGER_BEFORE="$(read_card)"
set +e
stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$TAXI_TARIFF" \
  --source stranger1 \
  -- \
  pay_trip \
  --driver "$STRANGER" \
  --card "$CARD" \
  --version 1 \
  --mode 1 \
  --metres 0 \
  --wait_secs 0 \
  --trip_hash "0303030303030303030303030303030303030303030303030303030303030303" >/tmp/kwanpass-stranger.out 2>/tmp/kwanpass-stranger.err
STRANGER_STATUS=$?
set -e
if [[ "$STRANGER_STATUS" -eq 0 ]]; then
  echo "stranger debit succeeded" >&2
  exit 1
fi
expect_eq stranger_balance "$(read_card)" "$STRANGER_BEFORE"
echo "stranger debit rejected"
