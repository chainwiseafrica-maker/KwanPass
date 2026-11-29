#!/usr/bin/env bash
# On Testnet, against the live FareEngine id: set a recovery address, block the
# card, show owner_withdraw returns CardBlocked, ops_refund pays that address
# once, and the second refund fails. Signs with the local stellar identity
# `admin`. Never prints a secret.
#
# Needs ADMIN_SECRET imported as the `admin` identity (the deployed FareEngine
# admin). A fresh card also needs POOL_SECRET as the `pool` identity so
# top_up_ref can put KGHS on the card. If either identity is missing, this
# stops before it sends a transaction.
source "$(dirname "$0")/common.sh"

missing=()
if ! stellar keys public-key admin >/dev/null 2>&1; then
  missing+=("admin (ADMIN_SECRET, the deployed FareEngine admin GD2NU6QJXVPPODWKZBEWLNM4AFAD7DDKSXEOUYWCJVXLZLY4FQBVYSAX)")
fi
if ! stellar keys public-key pool >/dev/null 2>&1; then
  missing+=("pool (POOL_SECRET, the KGHS pool that signs top_up_ref)")
fi
if ((${#missing[@]} > 0)); then
  echo "STOP before any Testnet write. Missing stellar identities:" >&2
  printf '  - %s\n' "${missing[@]}" >&2
  echo "Import them into ${STELLAR_CONFIG_DIR} from the gitignored env. Do not paste the secret into chat." >&2
  exit 2
fi

: "${FARE_ENGINE:=CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR}"
CARD="${CARD:-990001}"
AMOUNT="${AMOUNT:-20000000}"

fund_if_needed recovery-owner
fund_if_needed recovery-payee
OWNER="$(pub recovery-owner)"
PAYEE="$(pub recovery-payee)"
ADMIN="$(pub admin)"
echo "card $CARD owner $OWNER recovery $PAYEE"

echo "bind card to the throwaway owner"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=yes -- \
  bind_card --admin "$ADMIN" --card "$CARD" --owner "$OWNER"

REF="$(payment_ref_for "$((CARD + $(date +%s)))")"
echo "top_up_ref $AMOUNT stroops"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source pool --send=yes -- \
  top_up_ref --payer "$(pub pool)" --card "$CARD" --amount "$AMOUNT" --payment_ref "$REF"
echo "top_up tx $(explorer_tx "$LAST_HASH")"

echo "balance before"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=no -- balance --card "$CARD"
BEFORE="$LAST_OUT"

echo "owner_set_recovery"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source recovery-owner --send=yes -- \
  owner_set_recovery --owner "$OWNER" --card "$CARD" --recovery "$PAYEE"
echo "set recovery tx $(explorer_tx "$LAST_HASH")"

echo "block the card"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=yes -- \
  set_card_blocked --admin "$ADMIN" --card "$CARD" --blocked true
echo "block tx $(explorer_tx "$LAST_HASH")"

echo "owner_withdraw must fail with CardBlocked"
set +e
WITHDRAW_OUT="$(stellar contract invoke --id "$FARE_ENGINE" --source recovery-owner --send=yes -- \
  owner_withdraw --owner "$OWNER" --card "$CARD" --to "$OWNER" --amount "$AMOUNT" 2>&1)"
WITHDRAW_STATUS=$?
set -e
printf '%s\n' "$WITHDRAW_OUT"
if [[ "$WITHDRAW_STATUS" -eq 0 ]] || ! grep -q "CardBlocked" <<<"$WITHDRAW_OUT"; then
  echo "owner_withdraw did not return CardBlocked" >&2
  exit 1
fi

echo "payee balance before refund"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=no -- balance --card "$CARD"

echo "ops_refund"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=yes -- \
  ops_refund --caller "$ADMIN" --card "$CARD"
echo "refund tx $(explorer_tx "$LAST_HASH")"

echo "card balance after (expect 0)"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=no -- balance --card "$CARD"
echo "was $BEFORE"

echo "second refund must fail"
set +e
AGAIN="$(stellar contract invoke --id "$FARE_ENGINE" --source admin --send=yes -- \
  ops_refund --caller "$ADMIN" --card "$CARD" 2>&1)"
AGAIN_STATUS=$?
set -e
printf '%s\n' "$AGAIN"
if [[ "$AGAIN_STATUS" -eq 0 ]]; then
  echo "second ops_refund succeeded" >&2
  exit 1
fi
echo "second refund refused"
