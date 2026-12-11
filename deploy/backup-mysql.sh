#!/usr/bin/env bash
# Daily backup of the namma_wedding database. Installed by setup-server.sh as
# /usr/local/sbin/nammawedding-backup-mysql and run by /etc/cron.d/nammawedding-mysql-backup (as root).
#
# Run by hand:      sudo /usr/local/sbin/nammawedding-backup-mysql
# Restore a backup: gunzip -c /var/backups/nammawedding/mysql/<file>.sql.gz | sudo mysql namma_wedding
#
# Root connects through the local socket (Ubuntu's default auth_socket), so no password is stored anywhere.
set -euo pipefail

DB_NAME="${DB_NAME:-namma_wedding}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/nammawedding/mysql}"
KEEP_DAYS="${KEEP_DAYS:-7}"

umask 077
mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/${DB_NAME}-$(date +%Y-%m-%d_%H%M).sql.gz"
tmp="$file.partial"

# --single-transaction: consistent snapshot without locking the live site (InnoDB).
mysqldump --single-transaction --quick --routines --triggers --no-tablespaces \
  --default-character-set=utf8mb4 "$DB_NAME" | gzip -9 > "$tmp"
mv "$tmp" "$file"

# Keep the last KEEP_DAYS days.
find "$BACKUP_DIR" -name "${DB_NAME}-*.sql.gz" -type f -mtime "+$((KEEP_DAYS - 1))" -delete
find "$BACKUP_DIR" -name '*.partial' -type f -mmin +120 -delete

echo "$(date '+%F %T') backup ok: $file ($(du -h "$file" | cut -f1))"
