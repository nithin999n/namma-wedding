#!/usr/bin/env bash
# Creates the namma_wedding database and the dedicated MySQL user `namma_app` with a generated strong
# password, and writes DATABASE_URL + JWT_SECRET + TOTP_ENCRYPTION_KEY into /var/www/nammawedding/shared/.env (mode 600,
# owned by the app user). Other lines already in the .env are kept. Passwords are never printed.
#
#   sudo bash ~/deploy/create-database.sh            # first time (safe to re-run)
#   sudo bash ~/deploy/create-database.sh --rotate   # new DB password (updates .env; then redeploy)
set -Eeuo pipefail

APP_USER="nammawedding"
ENV_FILE="/var/www/nammawedding/shared/.env"
DB_NAME="namma_wedding"
DB_USER="namma_app"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SQL_FILE="$SCRIPT_DIR/mysql-create-user.sql"

# Any unexpected failure says where it happened instead of exiting silently.
trap 'echo "✖ create-database.sh failed at line $LINENO (exit $?). Nothing after this step was done." >&2' ERR

step() { printf '\n▶ %s\n' "$*"; }
ok()   { printf '  ✔ %s\n' "$*"; }
die()  { printf '  ✖ %s\n' "$*" >&2; exit 1; }

# N random letters/digits from `openssl rand`. Nothing in the pipe stops reading early: the old
# `tr < /dev/urandom | head -c N` killed tr with SIGPIPE (exit 141), and pipefail turned that into a
# silent exit. The string is cut to length by bash, not by a pipe.
random_secret() {
  local out=""
  while (( ${#out} < $1 )); do
    out+="$(openssl rand -base64 96 | LC_ALL=C tr -dc 'A-Za-z0-9')"
  done
  printf '%s' "${out:0:$1}"
}

# 40+ characters with upper, lower, digit and '_': passes MySQL's validate_password (if enabled)
# and needs no escaping in a URL.
db_password() {
  local p
  while :; do
    p="$(random_secret 32)_$(random_secret 8)"
    [[ $p =~ [A-Z] && $p =~ [a-z] && $p =~ [0-9] ]] && { printf '%s' "$p"; return; }
  done
}

# set_env KEY VALUE: replace KEY=... in the .env, or append it. Other lines are kept as they are.
set_env() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  grep -v "^${key}=" "$ENV_FILE" > "$tmp" || true   # grep exits 1 when nothing is left; that's fine
  printf '%s="%s"\n' "$key" "$value" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"
  rm -f "$tmp"
}

step "Checks"
[[ $EUID -eq 0 ]] || die "Run as root: sudo bash $0"
command -v mysql >/dev/null || die "mysql client not found. Run deploy/setup-server.sh first."
command -v openssl >/dev/null || die "openssl not found:  sudo apt-get install -y openssl"
[[ -f "$SQL_FILE" ]] || die "Missing $SQL_FILE (copy the whole deploy folder to the server)."
id "$APP_USER" >/dev/null 2>&1 || die "User $APP_USER does not exist. Run deploy/setup-server.sh first."
mysql -e 'SELECT 1' >/dev/null || die "Cannot connect to MySQL as root (sudo mysql). Is MySQL running?  sudo systemctl status mysql"
ok "Running as root, MySQL is reachable"

umask 077
step "Production settings file $ENV_FILE"
mkdir -p "$(dirname "$ENV_FILE")"
if [[ -f "$ENV_FILE" ]]; then
  ok "Exists, keeping its current values"
else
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
# "true" lets a test gateway (mock, or PayU in test mode) activate memberships for free on this server. Testing only.
ALLOW_MOCK_PAYMENTS="false"
# PayU: fill in the LIVE key and salt from the PayU dashboard, then set PAYMENT_PROVIDER="payu" and PAYU_MODE="live".
PAYU_KEY=""
PAYU_SALT=""
PAYU_MODE="live"

# Used once by `npm run db:seed:prod` to create the admin. Remove ADMIN_PASSWORD after seeding.
ADMIN_EMAIL="FILL_IN_ADMIN_EMAIL"
ADMIN_PASSWORD="FILL_IN_A_STRONG_ADMIN_PASSWORD"
EOF
  ok "Created with placeholders"
fi

step "Database '$DB_NAME' and MySQL user '$DB_USER'"
if [[ "${1:-}" == "--rotate" ]] || ! grep -q '^DATABASE_URL=' "$ENV_FILE"; then
  [[ "${1:-}" == "--rotate" ]] && ok "--rotate: generating a new password"
  DB_PASS="$(db_password)"
  ok "Generated a ${#DB_PASS}-character password"
  # Same statements as mysql-create-user.sql with the generated password. Substituted by bash and sent
  # on stdin, so the password never appears in a process list.
  sql="$(<"$SQL_FILE")"
  printf '%s\n' "${sql//REPLACE_WITH_A_STRONG_PASSWORD/$DB_PASS}" | mysql \
    || die "MySQL rejected the statements (see the error above)."
  ok "Database and user created / password set, privileges granted on $DB_NAME.* only"

  # Prove the new login works before writing it down (password passed via a 600 temp file, not argv).
  cnf="$(mktemp)"
  printf '[client]\nuser=%s\npassword=%s\nhost=localhost\n' "$DB_USER" "$DB_PASS" > "$cnf"
  if mysql --defaults-extra-file="$cnf" "$DB_NAME" -e 'SELECT 1' >/dev/null; then
    rm -f "$cnf"; ok "Logged in as $DB_USER successfully"
  else
    rm -f "$cnf"; die "Could not log in as $DB_USER with the new password."
  fi

  set_env DATABASE_URL "mysql://${DB_USER}:${DB_PASS}@localhost:3306/${DB_NAME}"
  unset DB_PASS sql
  ok "DATABASE_URL written"
else
  ok "DATABASE_URL already set, nothing to do (use --rotate for a new password)"
fi

step "JWT secret"
if grep -q '^JWT_SECRET=' "$ENV_FILE"; then
  ok "JWT_SECRET already set (kept, so members stay logged in)"
else
  set_env JWT_SECRET "$(random_secret 64)"
  ok "JWT_SECRET generated (64 characters)"
fi

step "Admin authenticator key"
if grep -q '^TOTP_ENCRYPTION_KEY=' "$ENV_FILE"; then
  ok "TOTP_ENCRYPTION_KEY already set (kept: a new one would lock every admin's authenticator)"
else
  set_env TOTP_ENCRYPTION_KEY "$(openssl rand -hex 32)"
  ok "TOTP_ENCRYPTION_KEY generated (32 bytes)"
fi

step "File owner and permissions"
chown "$APP_USER:$APP_USER" "$ENV_FILE"
chmod 600 "$ENV_FILE"
ok "$ENV_FILE is owned by $APP_USER, mode 600"

step "Summary (values hidden)"
grep -o '^[A-Z_][A-Z0-9_]*=' "$ENV_FILE" | tr -d '=' | sed 's/^/  · /' || true
missing="$(grep -o '^[A-Z_][A-Z0-9_]*=.*FILL_IN' "$ENV_FILE" | cut -d= -f1 || true)"
if [[ -n "$missing" ]]; then
  echo
  echo "Still to fill in (sudo nano $ENV_FILE):"
  printf '%s\n' "$missing" | sed 's/^/  - /'
else
  echo
  echo "✔ Done. All settings are filled in."
fi
