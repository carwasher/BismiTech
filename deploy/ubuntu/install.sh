#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$ROOT_DIR/.env.production"
COMPOSE_FILE="$ROOT_DIR/docker-compose.production.yml"

ask() {
  local name="$1"
  local prompt="$2"
  local default="${3:-}"
  local secret="${4:-false}"
  local value
  if [[ "$secret" == "true" ]]; then
    read -r -s -p "$prompt${default:+ [auto-generated]}: " value
    echo
  else
    read -r -p "$prompt${default:+ [$default]}: " value
  fi
  value="${value:-$default}"
  if [[ -z "$value" ]]; then
    echo "Value for $name is required" >&2
    exit 1
  fi
  printf '%s=%s\n' "$name" "$value" >> "$ENV_FILE"
}

random_secret() {
  openssl rand -hex 32
}

need_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Required command is missing: $1" >&2
    exit 1
  fi
}

need_command docker
need_command openssl

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose plugin is missing. Install Docker Engine with the Compose plugin first." >&2
  exit 1
fi

if [[ -f "$ENV_FILE" ]]; then
  read -r -p ".env.production already exists. Overwrite? [y/N]: " overwrite
  if [[ "${overwrite,,}" != "y" ]]; then
    echo "Keeping existing $ENV_FILE"
  else
    rm -f "$ENV_FILE"
  fi
fi

if [[ ! -f "$ENV_FILE" ]]; then
  touch "$ENV_FILE"
  ask DOMAIN "Public domain for the storefront, without https" "example.ru"
  ask TLS_EMAIL "Email for TLS certificate notifications" "admin@example.ru"
  ask DB_NAME "PostgreSQL database name" "bismitech_catering"
  ask DB_USERNAME "PostgreSQL username" "bismitech"
  ask DB_PASSWORD "PostgreSQL password" "$(random_secret)" true
  ask COOKIE_SECRET "Cookie/session secret" "$(random_secret)" true
  ask SUPERADMIN_IDENTIFIER "Superadmin login/email" "superadmin@example.ru"
  ask SUPERADMIN_PASSWORD "Superadmin password" "$(random_secret)" true
  ask SMTP_HOST "SMTP host" "smtp.example.ru"
  ask SMTP_PORT "SMTP port" "587"
  ask SMTP_SECURE "SMTP secure true/false" "false"
  ask SMTP_USER "SMTP username" "notifications@example.ru"
  ask SMTP_PASSWORD "SMTP password" "" true
  ask SMTP_FROM "SMTP From header" "BismiTech Catering <notifications@example.ru>"
  ask ADMIN_NOTIFICATION_EMAIL "Manager notification email" "manager@example.ru"
fi

cd "$ROOT_DIR"

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" build
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgres
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" --profile tools run --rm populate
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d

DOMAIN_VALUE="$(grep '^DOMAIN=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"

cat <<DONE

Deployment started.

Public storefront:
  https://$DOMAIN_VALUE

Private admin/dashboard/mailbox:
  Use SSH tunnel from your local machine:
  ssh -L 8081:127.0.0.1:8081 user@server-ip
  Then open http://127.0.0.1:8081/admin/

Private wiki:
  ssh -L 8082:127.0.0.1:8082 user@server-ip
  Then open http://127.0.0.1:8082/manager-wiki/

Check status:
  docker compose --env-file .env.production -f docker-compose.production.yml ps
DONE
