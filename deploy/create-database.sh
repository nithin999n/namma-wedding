#!/usr/bin/env bash
# Creates the namma_wedding database and the dedicated MySQL user `namma_app` with a generated strong
# password, and writes the production .env to /var/www/nammawedding/shared/.env (mode 600).
# Passwords are never printed.
#
#   sudo bash deploy/create-database.sh            # first time
#   sudo bash deploy/create-database.sh --rotate   # new DB password (updates .env; then redeploy or pm2 reload)
set -euo pipefail

APP_USER="nammawedding"
ENV_FILE="/var/www/nammawedding/shared/.env"
DB_NAME="namma_wedding"
DB_USER="namma_app"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo bash $0" >&2
  exit 1
fi

# Letters + digits + one '_' : strong, satisfies MySQL's password policy, and needs no escaping in a URL.
random_secret() { tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "$1"; }

# set_env KEY VALUE — replace KEY=... in the .env, or append it.
set_env() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  grep -v "^${key}=" "$ENV_FILE" > "$tmp" || true
  printf '%s="%s"\n' "$key" "$value" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"
  rm -f "$tmp"
}

umask 077
if [[ ! -f "$ENV_FILE" ]]; then
  cat > "$ENV_FILE" <<'EOF'
# Nammawedding production settings. Never commit or share this file.
NODE_ENV="production"
APP_URL="https://nammawedding.com"

# Gmail SMTP: SMTP_USER = the Gmail address, SMTP_PASS = a Google "App password" (not the normal password).
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_USER="nammawedding.help@gmail.com"
SMTP_PASS="FILL_IN_GMAIL_APP_PASSWORD"
MAIL_FROM="Nammawedding <nammawedding.help@gmail.com>"

STORAGE_DRIVER="local"
# Member photos live outside the code folder, so deploys never delete them.
UPLOAD_DIR="/var/lib/nammawedding/uploads"
PAYMENT_PROVIDER="mock"

# Used once by `npm run db:seed:prod` to create the admin. Remove ADMIN_PASSWORD after seeding.
ADMIN_EMAIL="FILL_IN_ADMIN_EMAIL"
ADMIN_PASSWORD="FILL_IN_A_STRONG_ADMIN_PASSWORD"
EOF
  echo "Created $ENV_FILE"
fi

if [[ "${1:-}" == "--rotate" ]] || ! grep -q '^DATABASE_URL=' "$ENV_FILE"; then
  DB_PASS="$(random_secret 32)_$(random_secret 8)"
  # Same statements as deploy/mysql-create-user.sql, with the generated password. Substituted by bash and
  # sent on stdin, so the password never appears in a process list.
  sql="$(<"$SCRIPT_DIR/mysql-create-user.sql")"
  printf '%s\n' "${sql//REPLACE_WITH_A_STRONG_PASSWORD/$DB_PASS}" | mysql
  set_env DATABASE_URL "mysql://${DB_USER}:${DB_PASS}@localhost:3306/${DB_NAME}"
  echo "MySQL user '${DB_USER}' ready; DATABASE_URL written to $ENV_FILE"
else
  echo "DATABASE_URL already set (use --rotate for a new password)"
fi

if ! grep -q '^JWT_SECRET=' "$ENV_FILE"; then
  set_env JWT_SECRET "$(random_secret 64)"
  echo "JWT_SECRET generated"
fi

chown "$APP_USER:$APP_USER" "$ENV_FILE"
chmod 600 "$ENV_FILE"

echo
echo "Now fill in the FILL_IN_ values:  sudo nano $ENV_FILE"
grep -o '^[A-Z_]*=.*FILL_IN[A-Z_]*' "$ENV_FILE" | cut -d= -f1 | sed 's/^/  - /' || true
