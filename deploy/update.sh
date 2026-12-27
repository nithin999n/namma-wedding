#!/usr/bin/env bash
# Deploy the latest code from GitHub. Run on the server as the app user:
#
#   sudo -iu nammawedding bin/update.sh              # deploy branch main
#   sudo -iu nammawedding bin/update.sh --rollback   # go back to the previous release
#
# Steps: pull (fresh clone into releases/<id>) → npm ci → prisma migrate deploy → next build
#        → switch `current` → pm2 reload → health check (auto-rollback if the new release does not answer).
# The live site keeps running the old release until the new one has built successfully, so a failed
# build never takes the site down. Uploads (/var/lib/nammawedding/uploads) and .env (shared/) are outside
# the releases and are never touched.
set -Eeuo pipefail

APP_ROOT="/var/www/nammawedding"
APP_NAME="nammawedding"
KEEP_RELEASES=3
HEALTH_URL="http://127.0.0.1:3000/"

cd "$APP_ROOT"
if [[ "$(id -un)" != "$APP_NAME" ]]; then
  echo "Run as the app user:  sudo -iu $APP_NAME bin/update.sh" >&2
  exit 1
fi

# One deploy at a time.
exec 9> "$APP_ROOT/.deploy.lock"
flock -n 9 || { echo "Another deploy is running." >&2; exit 1; }

log() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }
ok()  { printf '  ✔ %s\n' "$*"; }
trap 'echo "✖ update.sh failed at line $LINENO (exit $?)." >&2' ERR

reload_app() {
  pm2 startOrReload "$APP_ROOT/current/ecosystem.config.js" --update-env
  pm2 save >/dev/null
}

healthy() {
  for _ in $(seq 1 45); do
    if curl -fsS -o /dev/null --max-time 5 "$HEALTH_URL"; then return 0; fi
    sleep 2
  done
  return 1
}

switch_to() {
  ln -sfn "$1" "$APP_ROOT/current.tmp"
  mv -Tf "$APP_ROOT/current.tmp" "$APP_ROOT/current"
}

if [[ "${1:-}" == "--rollback" ]]; then
  live="$(readlink -f "$APP_ROOT/current")"
  # Release folders are named by date, so the previous one is the name just before the live one.
  # awk reads all its input (no early exit), so nothing upstream is killed by SIGPIPE under pipefail.
  prev="$(ls -1d "$APP_ROOT"/releases/*/ 2>/dev/null | sed 's:/$::' | sort | awk -v live="$live" '$0 == live { found = p } { p = $0 } END { print found }' || true)"
  [[ -n "$prev" ]] || { echo "No previous release to roll back to." >&2; exit 1; }
  log "Rolling back to $(basename "$prev")"
  switch_to "$prev"
  reload_app
  healthy && echo "Rolled back. Note: database migrations are NOT undone." || { echo "App did not answer after rollback - check: pm2 logs $APP_NAME" >&2; exit 1; }
  exit 0
fi

# REPO_URL (and optionally BRANCH) come from shared/deploy.conf, e.g.
#   REPO_URL="git@github.com:your-username/nammawedding.git"
[[ -f "$APP_ROOT/shared/deploy.conf" ]] && source "$APP_ROOT/shared/deploy.conf"
: "${REPO_URL:?Set REPO_URL in $APP_ROOT/shared/deploy.conf (see deploy/README.md step 7)}"
BRANCH="${BRANCH:-main}"

ENV_FILE="$APP_ROOT/shared/.env"
log "Check $ENV_FILE"
[[ -f "$ENV_FILE" ]] || { echo "Missing $ENV_FILE. Run: sudo bash ~/deploy/create-database.sh" >&2; exit 1; }
[[ -r "$ENV_FILE" ]] || {
  echo "$ENV_FILE is not readable by $APP_NAME. Fix with:" >&2
  echo "  sudo chown $APP_NAME:$APP_NAME $ENV_FILE && sudo chmod 600 $ENV_FILE" >&2
  exit 1
}
if grep -q 'FILL_IN' "$ENV_FILE"; then
  echo "Fill in the FILL_IN_ values in $ENV_FILE first:" >&2
  grep -o '^[A-Z_][A-Z0-9_]*=.*FILL_IN' "$ENV_FILE" | cut -d= -f1 | sed 's/^/  - /' >&2 || true
  exit 1
fi
for key in DATABASE_URL JWT_SECRET TOTP_ENCRYPTION_KEY; do
  grep -q "^${key}=" "$ENV_FILE" || { echo "$key is missing from $ENV_FILE. Run: sudo bash ~/deploy/create-database.sh" >&2; exit 1; }
done
# `npm ci` runs `prisma generate` (postinstall), and prisma.config.ts needs DATABASE_URL. The .env is also
# linked into the release, but export it explicitly so it is set no matter where Prisma looks.
# Only DATABASE_URL is exported: other secrets stay out of the environment of npm install scripts.
db_line="$(grep -m1 '^DATABASE_URL=' "$ENV_FILE")"
db_url="${db_line#DATABASE_URL=}"; db_url="${db_url#\"}"; db_url="${db_url%\"}"
export DATABASE_URL="$db_url"
unset db_line db_url
ok "Settings complete; DATABASE_URL loaded (value hidden)"

RELEASE="$APP_ROOT/releases/$(date +%Y%m%d-%H%M%S)"
SWITCHED=0
on_exit() {
  local code=$?
  if [[ $code -ne 0 && $SWITCHED -eq 0 ]]; then
    rm -rf "$RELEASE"
    echo -e "\n✖ Deploy failed (exit $code). The live site was NOT changed." >&2
  fi
}
trap on_exit EXIT

log "Pull $BRANCH from GitHub"
git clone --quiet --depth 1 --branch "$BRANCH" "$REPO_URL" "$RELEASE"
git -C "$RELEASE" log -1 --format='  %h %s (%cr)'
ln -s "$ENV_FILE" "$RELEASE/.env"
ok "Linked shared/.env into the release"
cd "$RELEASE"

log "Install dependencies (npm ci)"
# --include=dev: the build needs devDependencies even if NODE_ENV=production is set in this shell.
npm ci --no-audit --no-fund --include=dev
ok "Dependencies installed, Prisma client generated"

log "Database migrations (prisma migrate deploy)"
npx prisma migrate deploy
ok "Database schema is up to date"

log "Build (next build)"
NODE_OPTIONS="--max-old-space-size=1536" npm run build
ok "Build finished"

log "Switch to the new release and reload"
PREVIOUS="$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)"
switch_to "$RELEASE"
SWITCHED=1
reload_app
ok "pm2 reloaded; waiting for the app to answer on $HEALTH_URL"

if ! healthy; then
  echo "✖ New release did not answer on $HEALTH_URL" >&2
  if [[ -n "$PREVIOUS" && -d "$PREVIOUS" ]]; then
    echo "  Rolling back to $(basename "$PREVIOUS")" >&2
    switch_to "$PREVIOUS"
    reload_app
  fi
  echo "  See: pm2 logs $APP_NAME --lines 100" >&2
  exit 1
fi

ok "App is answering"

# Keep this script up to date for the next deploy.
install -m 755 "$RELEASE/deploy/update.sh" "$APP_ROOT/bin/update.sh"
ok "bin/update.sh refreshed from this release"

log "Remove old releases (keep $KEEP_RELEASES)"
ls -1d "$APP_ROOT"/releases/*/ | sed 's:/$::' | sort -r | tail -n +$((KEEP_RELEASES + 1)) | while read -r old; do
  [[ "$old" == "$(readlink -f "$APP_ROOT/current")" ]] || rm -rf "$old"
done

echo -e "\n✔ Deployed $(basename "$RELEASE") — https://nammawedding.com"
