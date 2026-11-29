#!/usr/bin/env bash
# Canonical Testnet history: top-up, bus, discounted train, 40-row tap_batch,
# a replay of that batch, a taxi trip, and a driver withdraw.
# Needs the admin, pool, validator, and driver identities from scripts/testnet-setup.sh.
# Prints transaction hashes only. Does not print seeds.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=common.sh
source "$ROOT/scripts/common.sh"

ENV_FILE="$ROOT/.env.testnet"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE. Run scripts/testnet-setup.sh or scripts/export-demo-env.sh first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "$ENV_FILE"
set +a

CARD="${DEMO_CARD:-1020}"
TOP_UP=500000000
BUS_FARE=50000000
TRAIN_FARE=40000000
# 3.2 km and 4 minutes: 10 + 9.6 + 2 = 21.60 GHS.
METRES=3200
WAIT_SECS=240
TAXI_FARE=216000000
TRIP_HASH="0202020202020202020202020202020202020202020202020202020202020202"
SEQ_BASE=50001

expect_eq() {
  local name="$1" got="$2" want="$3"
  if [[ "$got" != "$want" ]]; then
    echo "mismatch $name: got $got want $want" >&2
    exit 1
  fi
}

batch_json() {
  local start="$1"
  python3 - "$start" <<'PY'
import json, sys
start = int(sys.argv[1])
rows = []
for offset in range(40):
    rows.append({
        "card": 1001 + offset,
        "mode": 1,
        "km": 1,
        "client_seq": start + offset,
    })
print(json.dumps(rows, separators=(",", ":")))
PY
}

status_of_first() {
  python3 -c 'import json,sys; data=json.loads(sys.stdin.read()); row=data[0]; print(row.get("status", ""))' <<<"$1"
}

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
  --payment_ref "$(payment_ref_for "9$CARD$TOP_UP")"
TOPUP_TX="$LAST_HASH"

echo "bus tap_seq"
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
  --client_seq 9001
BUS_TX="$LAST_HASH"
BUS_CHARGED="$(printf '%s' "$LAST_OUT" | charged_of)"

echo "train tap_seq inside the bus window"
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
  --client_seq 9002
TRAIN_TX="$LAST_HASH"
TRAIN_CHARGED="$(printf '%s' "$LAST_OUT" | charged_of)"

TAPS="$(batch_json "$SEQ_BASE")"
echo "tap_batch 40 rows, client_seq ${SEQ_BASE} through $((SEQ_BASE + 39))"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source validator1 \
  -- \
  tap_batch \
  --validator "$VALIDATOR1" \
  --taps "$TAPS"
BATCH_TX="$LAST_HASH"

echo "replay the same 40 rows"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$FARE_ENGINE" \
  --source validator1 \
  -- \
  tap_batch \
  --validator "$VALIDATOR1" \
  --taps "$TAPS"
REPLAY_TX="$LAST_HASH"
REPLAY_STATUS="$(status_of_first "$LAST_OUT")"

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

echo "taxi pay_trip ${METRES} metres, ${WAIT_SECS} seconds"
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

echo "driver withdraw"
run_stellar stellar contract invoke \
  --network "$STELLAR_NETWORK" \
  --id "$SETTLEMENT" \
  --source driver1 \
  -- \
  withdraw \
  --recipient "$DRIVER1"
WITHDRAW_TX="$LAST_HASH"

expect_eq bus_fare "$BUS_CHARGED" "$BUS_FARE"
expect_eq train_fare "$TRAIN_CHARGED" "$TRAIN_FARE"
expect_eq taxi_fare "$TAXI_CHARGED" "$TAXI_FARE"
if [[ "$REPLAY_STATUS" != "1" && "$REPLAY_STATUS" != "Duplicate" ]]; then
  echo "replay did not report Duplicate (got $REPLAY_STATUS)" >&2
  exit 1
fi

echo
echo "top_up $TOPUP_TX"
echo "$(explorer_tx "$TOPUP_TX")"
echo "bus $BUS_TX"
echo "$(explorer_tx "$BUS_TX")"
echo "train $TRAIN_TX"
echo "$(explorer_tx "$TRAIN_TX")"
echo "tap_batch $BATCH_TX"
echo "$(explorer_tx "$BATCH_TX")"
echo "replay $REPLAY_TX"
echo "$(explorer_tx "$REPLAY_TX")"
echo "taxi $TAXI_TX"
echo "$(explorer_tx "$TAXI_TX")"
echo "withdraw $WITHDRAW_TX"
echo "$(explorer_tx "$WITHDRAW_TX")"
