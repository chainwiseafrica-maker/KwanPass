#!/usr/bin/env bash
# One command to bring up (or upgrade) the KwanPass anchor + gateway on a single Docker VM.
#   cd deploy && ./bootstrap.sh
# Idempotent: safe to re-run after `git pull`. It never prints secrets.
set -euo pipefail
cd "$(dirname "$0")"

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

for bin in docker curl openssl; do command -v "$bin" >/dev/null || die "$bin is required"; done
docker compose version >/dev/null 2>&1 || die "the docker compose plugin is required"
DC="docker compose -f docker-compose.prod.yml"
$DC version >/dev/null 2>&1 || DC="sudo docker compose -f docker-compose.prod.yml"

[ -f .env ] || { cp .env.example .env; say "created .env from .env.example"; }
chmod 600 .env

get() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }
set_kv() { # set_kv KEY VALUE (replaces the line, or appends)
  if grep -qE "^$1=" .env; then
    awk -v k="$1" -v v="$2" 'BEGIN{FS=OFS="="} $1==k {print k"="v; next} {print}' .env > .env.tmp && mv .env.tmp .env
  else
    printf '%s=%s\n' "$1" "$2" >> .env
  fi
  chmod 600 .env
}

# 1. Public hostname: your domain, or <ip-with-dashes>.sslip.io (free, real Let's Encrypt cert).
if [ -z "$(get PUBLIC_HOST)" ]; then
  IP="$(curl -fsS4 --max-time 8 https://api.ipify.org || curl -fsS4 --max-time 8 https://ifconfig.me)" || die "could not detect the public IPv4; set PUBLIC_HOST in .env"
  set_kv PUBLIC_HOST "${IP//./-}.sslip.io"
  say "PUBLIC_HOST=${IP//./-}.sslip.io (free sslip.io name for $IP)"
fi
PUBLIC_HOST="$(get PUBLIC_HOST)"

# 2. Values only you can provide.
missing=()
for k in PAYSTACK_SECRET_KEY ADMIN_SECRET POOL_SECRET; do [ -n "$(get $k)" ] || missing+=("$k"); done
if [ "${#missing[@]}" -gt 0 ]; then
  die "fill these in deploy/.env, then re-run: ${missing[*]}"
fi

# 3. Secrets we generate (once).
for k in DB_PASSWORD SEP24_INTERACTIVE_JWT_SECRET SEP24_MORE_INFO_JWT_SECRET SEP10_JWT_SECRET SEP45_JWT_SECRET PLATFORM_API_SECRET CALLBACK_API_SECRET ANCHOR_SESSION_SECRET CARD_PROOF_SECRET; do
  [ -n "$(get $k)" ] || set_kv "$k" "$(openssl rand -hex 32)"
done
if [ -z "$(get CHANNELS_API_KEY)" ]; then
  say "requesting a free OpenZeppelin Channels testnet key"
  KEY="$(curl -fsS --max-time 20 https://channels.openzeppelin.com/testnet/gen | sed -n 's/.*"apiKey"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  [ -n "$KEY" ] || die "Channels did not return a key; paste one into CHANNELS_API_KEY"
  set_kv CHANNELS_API_KEY "$KEY"
fi

# 4. Accounts, KGHS trustline and float, and the Anchor Platform config (runs inside the image).
say "building images"
$DC build anchor gateway
say "provisioning the anchor accounts and rendering config"
mkdir -p generated
$DC run --rm --no-deps \
  -v "$PWD/.env:/work/.env" -v "$PWD/generated:/work/generated" \
  -e WORK_DIR=/work anchor node --disable-warning=ExperimentalWarning --import tsx scripts/provision.ts

# 5. Up.
say "starting the stack (only ports 80 and 443 are published; 8085 stays private)"
$DC up -d --remove-orphans

say "waiting for https://$PUBLIC_HOST (first start fetches the certificate and boots the JVM; up to ~3 min)"
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "https://$PUBLIC_HOST/.well-known/stellar.toml" >/dev/null 2>&1; then ok=1; break; fi
  sleep 3
done
[ "${ok:-0}" = 1 ] || { $DC ps; die "stellar.toml is not reachable yet. Check: $DC logs --tail 50 caddy platform"; }

cat <<DONE

KwanPass anchor stack is up.

  stellar.toml     https://$PUBLIC_HOST/.well-known/stellar.toml
  Gateway          https://$PUBLIC_HOST/gw/api/health
  Paystack webhook https://$PUBLIC_HOST/paystack/webhook   (add in Paystack dashboard > Settings > API Keys & Webhooks, Test mode)
  Platform API     private (not published); check: ss -ltnp | grep 8085  (nothing on 0.0.0.0)

Point the web app at this gateway: in apps/web/public/kwanpass.staging.json set
  "gateway": { "url": "https://$PUBLIC_HOST/gw", ... }
and add the web origin to WEB_ORIGINS in deploy/.env (then re-run ./bootstrap.sh).

Verify the wallet side against the public anchor from anywhere:
  ANCHOR_HOME_DOMAIN=$PUBLIC_HOST pnpm --filter @kwanpass/gateway exec tsx scripts/e2e-testanchor.ts   (see deploy/README.md)
DONE
