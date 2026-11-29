#!/usr/bin/env bash
# Boots the KwanPass anchor (Stellar Anchor Platform) for KGHS on testnet.
#  - creates + funds the SEP-10 signing account and the KGHS distribution account
#  - adds the KGHS trustline and moves a float of KGHS from the issuer
#  - generates a random DB_PASSWORD (no default anywhere)
#  - writes all secrets to $ANCHOR_SECRETS (chmod 600, outside git)
#  - renders config/generated/{assets.yaml,stellar.toml} and runs docker compose
set -euo pipefail
cd "$(dirname "$0")"
REPO_ROOT="$(cd ../../.. && pwd)"
export STELLAR_CONFIG_HOME="${STELLAR_CONFIG_HOME:-$REPO_ROOT/.stellar-cli}"
ANCHOR_SECRETS="${ANCHOR_SECRETS:-$REPO_ROOT/../kwanpass-secrets/anchor.env}"
NET="--network testnet"
KGHS_ISSUER="${KGHS_ISSUER:-$(stellar keys address issuer)}"
ANCHOR_URL="${ANCHOR_URL:-http://localhost:8080}"
FLOAT_STROOPS="${FLOAT_STROOPS:-100000000000}" # 10,000 KGHS

ensure_key() {
  if ! stellar keys address "$1" >/dev/null 2>&1; then
    stellar keys generate "$1" $NET --fund >/dev/null
    echo "created $1: $(stellar keys address "$1")"
  fi
}
ensure_key anchor-sep10
ensure_key anchor-dist
SEP10_ACCOUNT="$(stellar keys address anchor-sep10)"
DISTRIBUTION_ACCOUNT="$(stellar keys address anchor-dist)"

if ! curl -fsS "https://horizon-testnet.stellar.org/accounts/$DISTRIBUTION_ACCOUNT" | grep -q "\"asset_code\": \"KGHS\""; then
  stellar tx new change-trust --source anchor-dist --line "KGHS:$KGHS_ISSUER" $NET >/dev/null
  stellar tx new payment --source issuer --destination "$DISTRIBUTION_ACCOUNT" --asset "KGHS:$KGHS_ISSUER" --amount "$FLOAT_STROOPS" $NET >/dev/null
  echo "distribution account trusts KGHS and holds the float"
fi

if [ ! -f "$ANCHOR_SECRETS" ]; then
  umask 077
  {
    echo "SEP10_SIGNING_SEED=$(stellar keys show anchor-sep10)"
    echo "DISTRIBUTION_SECRET=$(stellar keys show anchor-dist)"
    for k in SEP24_INTERACTIVE_JWT_SECRET SEP24_MORE_INFO_JWT_SECRET SEP10_JWT_SECRET SEP45_JWT_SECRET PLATFORM_API_SECRET CALLBACK_API_SECRET ANCHOR_SESSION_SECRET; do
      echo "$k=$(openssl rand -hex 32)"
    done
  } > "$ANCHOR_SECRETS"
  echo "wrote $ANCHOR_SECRETS"
fi

# Database password: random per install, never a default. Older installs get one appended.
if ! grep -q '^DB_PASSWORD=' "$ANCHOR_SECRETS"; then
  (umask 077; echo "DB_PASSWORD=$(openssl rand -hex 24)" >> "$ANCHOR_SECRETS")
  echo "generated DB_PASSWORD in $ANCHOR_SECRETS"
  # An existing Postgres volume still has the old password; rotate it in place.
  DBC="$(${DOCKER:-docker} ps --format '{{.Names}}' | grep -E 'anchor-db-1$' || true)"
  if [ -n "$DBC" ]; then
    NEWPW="$(grep '^DB_PASSWORD=' "$ANCHOR_SECRETS" | cut -d= -f2)"
    ${DOCKER:-docker} exec "$DBC" psql -U postgres -c "ALTER USER postgres PASSWORD '$NEWPW'" >/dev/null
    echo "rotated the running database password"
  fi
fi

set -a; . "$ANCHOR_SECRETS"; set +a
mkdir -p config/generated
export KGHS_ISSUER DISTRIBUTION_ACCOUNT SEP10_ACCOUNT ANCHOR_URL
# Same rule as cashOutReady in services/anchor/src/cash.ts.
withdraw_enabled=false
redemption='KGHS is spent on fares. Mobile-money cash-out stays off until a Paystack test key and the issuer key are configured.'
if [[ "${PAYSTACK_SECRET_KEY:-}" == sk_test_* ]] && [[ "${ISSUER_SECRET:-}" =~ ^S[A-Z2-7]{55}$ ]]; then
  withdraw_enabled=true
  redemption='Withdraw KGHS to mobile money through SEP-24. Paystack test mode does not move real cedis.'
fi
envsubst < config/assets.yaml.template > config/generated/assets.yaml
envsubst < config/stellar.toml.template > config/generated/stellar.toml
sed -i \
  -e "s|__WITHDRAW_ENABLED__|${withdraw_enabled}|g" \
  -e "s|__REDEMPTION_INSTRUCTIONS__|${redemption}|g" \
  config/generated/assets.yaml config/generated/stellar.toml
${DOCKER:-docker} compose -f docker-compose.yaml ${COMPOSE_OVERRIDE:+-f $COMPOSE_OVERRIDE} up -d
echo "SEP server:   $ANCHOR_URL  (stellar.toml at /.well-known/stellar.toml)"
echo "Platform API: http://127.0.0.1:8085 (private)"
echo "SEP-10 key:   $SEP10_ACCOUNT"
echo "Distribution: $DISTRIBUTION_ACCOUNT"
