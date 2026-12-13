#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 Lightsail instance for Nammawedding.
# Safe to re-run (every step checks before it changes anything).
#
#   sudo bash deploy/setup-server.sh
#
# Installs: Node.js LTS (NodeSource), PM2, MySQL 8, Nginx, Certbot, Git; adds 2 GB swap;
# firewall allows only SSH (22), HTTP (80) and HTTPS (443); creates the app user and folders;
# installs the daily backup of the database and member photos (kept 7 days).
set -euo pipefail

# Node 22 = the version the app is developed and tested on (LTS until April 2027).
# To move to a newer LTS (e.g. 24), test locally first, then change this and re-run.
NODE_MAJOR="${NODE_MAJOR:-22}"

APP_USER="nammawedding"
APP_ROOT="/var/www/nammawedding"            # code: releases/, current -> releases/<id>, shared/.env, logs/
UPLOAD_DIR="/var/lib/nammawedding/uploads"  # member photos: outside the code, so deploys never touch them
BACKUP_DIR="/var/backups/nammawedding/mysql"
PHOTO_BACKUP_DIR="/var/backups/nammawedding/photos"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo bash $0" >&2
  exit 1
fi
export DEBIAN_FRONTEND=noninteractive
step() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }

step "System updates"
apt-get update -y
apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg git ufw unattended-upgrades rsync
timedatectl set-timezone Asia/Kolkata

step "2 GB swap (helps 'next build' on a 2 GB server)"
# Read /proc/swaps directly: `swapon --show | grep -q` can trip SIGPIPE under pipefail.
if ! grep -qs '^/swapfile ' /proc/swaps; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -q vm.swappiness=10
echo 'vm.swappiness=10' > /etc/sysctl.d/99-nammawedding-swap.conf

step "Firewall: allow 22, 80, 443 only"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status verbose

step "Node.js ${NODE_MAJOR}.x (NodeSource) + PM2"
if ! command -v node >/dev/null || [[ "$(node -v | cut -d. -f1)" != "v${NODE_MAJOR}" ]]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y nodejs
fi
node -v
npm -v
command -v pm2 >/dev/null || npm install -g pm2
pm2 -v

step "MySQL 8"
apt-get install -y mysql-server
# Small-server tuning (2 GB RAM shared with Node.js and Nginx). MySQL listens on localhost only.
cat > /etc/mysql/mysql.conf.d/zz-nammawedding.cnf <<'EOF'
[mysqld]
bind-address            = 127.0.0.1
mysqlx-bind-address     = 127.0.0.1
innodb_buffer_pool_size = 256M
performance_schema      = OFF
max_connections         = 60
character-set-server    = utf8mb4
collation-server        = utf8mb4_unicode_ci
EOF
systemctl enable --now mysql
systemctl restart mysql
mysql --version

step "Nginx + Certbot"
apt-get install -y nginx certbot python3-certbot-nginx
systemctl enable --now nginx

step "App user '${APP_USER}' and folders"
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "$APP_ROOT" --shell /bin/bash "$APP_USER"
fi
install -d -o "$APP_USER" -g "$APP_USER" -m 755 "$APP_ROOT" "$APP_ROOT/releases" "$APP_ROOT/bin"
install -d -o "$APP_USER" -g "$APP_USER" -m 750 "$APP_ROOT/shared" "$APP_ROOT/logs"
install -d -o "$APP_USER" -g "$APP_USER" -m 700 "$APP_ROOT/.ssh"
install -d -o "$APP_USER" -g "$APP_USER" -m 750 "$UPLOAD_DIR"
# First deploy runs this copy; every deploy then refreshes it from the new release.
install -o "$APP_USER" -g "$APP_USER" -m 755 "$SCRIPT_DIR/update.sh" "$APP_ROOT/bin/update.sh"

step "PM2 starts the app on boot (as ${APP_USER})"
pm2 startup systemd -u "$APP_USER" --hp "$APP_ROOT" >/dev/null
sudo -iu "$APP_USER" pm2 install pm2-logrotate >/dev/null 2>&1 || true

step "Daily backup at 02:30 IST, kept 7 days → ${BACKUP_DIR} (database) and ${PHOTO_BACKUP_DIR} (photos)"
install -d -m 700 "$BACKUP_DIR" "$PHOTO_BACKUP_DIR"
install -m 755 "$SCRIPT_DIR/backup-mysql.sh" /usr/local/sbin/nammawedding-backup-mysql
cat > /etc/cron.d/nammawedding-mysql-backup <<'EOF'
# Daily backup of the namma_wedding database and member photos (see deploy/backup-mysql.sh). Server time (IST).
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 2 * * * root /usr/local/sbin/nammawedding-backup-mysql >> /var/log/nammawedding-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/nammawedding-mysql-backup

step "Done"
cat <<EOF
Server is ready. Next (see deploy/README.md):
  - step 7: create the database and .env:   sudo bash $SCRIPT_DIR/create-database.sh
  - step 8: GitHub deploy key for ${APP_USER}
Versions: node $(node -v), $(mysql --version | awk '{print $1, $2, $3}'), $(nginx -v 2>&1)
EOF
