#!/usr/bin/env bash
# Drives one real SEP-24 deposit on testnet without a browser.
#   sep24-drive.sh <card> <amount> [momo|test_card]
# momo      -> Paystack test MoMo (0551234987), approved by Paystack test mode
# test_card -> Paystack test card 4084 0840 8408 4081 via the Charge API
#              (needs TEST_DIRECT_CARD=1 on the anchor, test keys only)
set -euo pipefail
CARD="$1"; AMOUNT="$2"; METHOD="${3:-momo}"
GATEWAY="${GATEWAY:-http://localhost:8795}"; ANCHOR="${ANCHOR:-http://localhost:8092}"
py() { python3 -c "$1"; }
START=$(curl -fsS -X POST "$GATEWAY/api/topups/sep24" -H 'content-type: application/json' -d "{\"card\":\"$CARD\",\"amount\":\"$AMOUNT\"}")
ID=$(echo "$START" | py "import json,sys;print(json.load(sys.stdin)['data']['id'])")
URL=$(echo "$START" | py "import json,sys;print(json.load(sys.stdin)['data']['url'])")
echo "sep24 id: $ID"
SESSION=$(curl -fsS "$URL" | py "import sys,re;print(re.search(r'const session=\"([^\"]+)\"',sys.stdin.read()).group(1))")
if [ "$METHOD" = test_card ]; then
  EXTRA='"test_card":{"number":"4084084084084081","cvv":"408","expiry_month":"12","expiry_year":"2030"}'
else
  EXTRA='"provider":"mtn","phone":"0551234987"'
fi
PAY=$(curl -sS -X POST "$ANCHOR/sep24/pay" -H 'content-type: application/json' -d "{\"session\":\"$SESSION\",\"amount\":\"$AMOUNT\",\"method\":\"$METHOD\",$EXTRA,\"email\":\"rider@example.com\"}")
echo "pay: $PAY"
REF=$(echo "$PAY" | py "import json,sys;print(json.load(sys.stdin)['reference'])")
for _ in $(seq 1 40); do
  S=$(curl -fsS "$ANCHOR/sep24/status?session=$SESSION&reference=$REF")
  echo "$(date +%T) $S"
  echo "$S" | grep -qE '"state":"(completed|failed)"' && break
  sleep 4
done
curl -fsS "$GATEWAY/api/topups/sep24/$ID" | py "import json,sys;d=json.load(sys.stdin)['data'];print('anchor tx:',d['status'],d.get('stellar_transaction_id'),d.get('amount_in'))"
