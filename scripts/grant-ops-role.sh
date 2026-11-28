#!/usr/bin/env bash
# Grant (or revoke) the scoped operations role to an address, usually the
# operator's passkey smart account (C...). The role can block/unblock cards and
# switch registered validators on or off. It cannot change fares, register
# validators, bind cards, move revenue or upgrade contracts.
# Signs with the local `admin` identity on this box only.
#   FARE_ENGINE=C... scripts/grant-ops-role.sh C...ADDRESS [true|false]
source "$(dirname "$0")/common.sh"
: "${FARE_ENGINE:?set FARE_ENGINE}"
WHO="${1:?usage: grant-ops-role.sh <address> [true|false]}"
ENABLED="${2:-true}"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=yes -- \
  set_ops --admin "$(pub admin)" --who "$WHO" --enabled "$ENABLED"
run_stellar stellar contract invoke --id "$FARE_ENGINE" --source admin --send=no -- is_ops --who "$WHO"
