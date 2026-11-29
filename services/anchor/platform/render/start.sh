#!/usr/bin/env bash
# Render entrypoint for the KwanPass Anchor Platform container.
# Renders stellar.toml / assets.yaml from the templates with the public Render
# hostname, maps our secret names to Anchor Platform's SECRET_* names, then
# starts the SEP server (public, $PORT) and the Platform API (private, 8085).
# Never echoes secret values.
set -euo pipefail

ANCHOR_HOST_NAME="${ANCHOR_HOST_NAME:-${RENDER_EXTERNAL_HOSTNAME:-}}"
need() { for k in "$@"; do [ -n "${!k:-}" ] || { echo "missing env $k" >&2; exit 1; }; done; }
need ANCHOR_HOST_NAME BUSINESS_HOST_NAME KGHS_ISSUER DISTRIBUTION_ACCOUNT SEP10_ACCOUNT \
  SEP10_SIGNING_SEED SEP24_INTERACTIVE_JWT_SECRET SEP24_MORE_INFO_JWT_SECRET SEP10_JWT_SECRET \
  SEP45_JWT_SECRET PLATFORM_API_SECRET CALLBACK_API_SECRET DATA_HOST DATA_PORT DATA_DATABASE DATA_USER DATA_PASSWORD

# fromService hostnames may arrive bare (RENDER_EXTERNAL_HOSTNAME); strip any scheme.
ANCHOR_HOST_NAME="${ANCHOR_HOST_NAME#https://}"; ANCHOR_HOST_NAME="${ANCHOR_HOST_NAME%/}"
BUSINESS_HOST_NAME="${BUSINESS_HOST_NAME#https://}"; BUSINESS_HOST_NAME="${BUSINESS_HOST_NAME%/}"
export ANCHOR_URL="https://${ANCHOR_HOST_NAME}"
BUSINESS_URL="https://${BUSINESS_HOST_NAME}"

mkdir -p /tmp/kwanpass-config
# Same rule as cashOutReady in services/anchor/src/cash.ts.
withdraw_enabled=false
redemption='KGHS is spent on fares. Mobile-money cash-out stays off until a Paystack test key and the issuer key are configured.'
if [[ "${PAYSTACK_SECRET_KEY:-}" == sk_test_* ]] && [[ "${ISSUER_SECRET:-}" =~ ^S[A-Z2-7]{55}$ ]]; then
  withdraw_enabled=true
  redemption='Withdraw KGHS to mobile money through SEP-24. Paystack test mode does not move real cedis.'
fi
render() {
  sed -e "s|\${KGHS_ISSUER}|${KGHS_ISSUER}|g" \
      -e "s|\${DISTRIBUTION_ACCOUNT}|${DISTRIBUTION_ACCOUNT}|g" \
      -e "s|\${SEP10_ACCOUNT}|${SEP10_ACCOUNT}|g" \
      -e "s|\${ANCHOR_URL}|${ANCHOR_URL}|g" \
      -e "s|https://kwanpass-web-rpq9.onrender.com|${ORG_URL:-https://kwanpass-web-rpq9.onrender.com}|g" \
      -e "s|__WITHDRAW_ENABLED__|${withdraw_enabled}|g" \
      -e "s|__REDEMPTION_INSTRUCTIONS__|${redemption}|g" "$1" > "$2"
}
render /kwanpass/config/assets.yaml.template /tmp/kwanpass-config/assets.yaml
render /kwanpass/config/stellar.toml.template /tmp/kwanpass-config/stellar.toml

export ASSETS_TYPE=file ASSETS_VALUE=/tmp/kwanpass-config/assets.yaml
export SEP1_TOML_TYPE=file SEP1_TOML_VALUE=/tmp/kwanpass-config/stellar.toml
export SEP10_HOME_DOMAINS="$ANCHOR_HOST_NAME" SEP10_WEB_AUTH_DOMAIN="$ANCHOR_HOST_NAME"
export SEP45_HOME_DOMAINS="$ANCHOR_HOST_NAME" SEP45_WEB_AUTH_DOMAIN="$ANCHOR_HOST_NAME"
export SEP24_INTERACTIVE_URL_BASE_URL="$BUSINESS_URL/sep24/interactive"
export SEP24_MORE_INFO_URL_BASE_URL="$BUSINESS_URL/sep24/more_info"
export CALLBACK_API_BASE_URL="${CALLBACK_API_BASE_URL:-http://${BUSINESS_PRIVATE_HOST:?}:10000/callbacks}"

export SECRET_SEP10_SIGNING_SEED="$SEP10_SIGNING_SEED"
export SECRET_SEP24_INTERACTIVE_URL_JWT_SECRET="$SEP24_INTERACTIVE_JWT_SECRET"
export SECRET_SEP24_MORE_INFO_URL_JWT_SECRET="$SEP24_MORE_INFO_JWT_SECRET"
export SECRET_SEP10_JWT_SECRET="$SEP10_JWT_SECRET"
export SECRET_SEP45_JWT_SECRET="$SEP45_JWT_SECRET"
export SECRET_PLATFORM_API_AUTH_SECRET="$PLATFORM_API_SECRET"
export SECRET_CALLBACK_API_AUTH_SECRET="$CALLBACK_API_SECRET"
export DATA_SERVER="${DATA_HOST}:${DATA_PORT}"
export SECRET_DATA_USERNAME="$DATA_USER" SECRET_DATA_PASSWORD="$DATA_PASSWORD"

echo "anchor: home domain $ANCHOR_HOST_NAME, interactive $BUSINESS_URL, callbacks $CALLBACK_API_BASE_URL"
exec java ${JVM_FLAGS:-} -jar /app/anchor-platform-runner.jar ${AP_COMPONENTS:---sep-server --platform-server --stellar-observer}
