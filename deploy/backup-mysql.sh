#!/usr/bin/env bash
# Daily backup of the namma_wedding database AND the member photos. Installed by setup-server.sh as
# /usr/local/sbin/nammawedding-backup-mysql and run by /etc/cron.d/nammawedding-mysql-backup (as root).
# (The name is kept from when it only backed up MySQL, so servers set up earlier keep working.)
#
# Run by hand:  sudo /usr/local/sbin/nammawedding-backup-mysql
# Restore:      see "Restore a backup" in deploy/README.md
#
# Database: a gzipped dump per day in /var/backups/nammawedding/mysql.
# Photos:   a dated snapshot folder per day in /var/backups/nammawedding/photos. Each snapshot is a complete copy
#           you can restore from, but photos that were already in the previous snapshot are hard links to it, so
#           only new photos take extra disk space. (Photo files are never changed after upload: new photo = new file.)
# Both keep the last KEEP_DAYS days. Root connects to MySQL through the local socket (Ubuntu's default auth_socket),
# so no password is stored anywhere.
set -euo pipefail

DB_NAME="${DB_NAME:-namma_wedding}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/nammawedding/mysql}"
UPLOAD_DIR="${UPLOAD_DIR:-/var/lib/nammawedding/uploads}"
PHOTO_BACKUP_DIR="${PHOTO_BACKUP_DIR:-/var/backups/nammawedding/photos}"
KEEP_DAYS="${KEEP_DAYS:-7}"

umask 077
stamp="$(date +%Y-%m-%d_%H%M%S)"

# ── Database ──────────────────────────────────────────────────
mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/${DB_NAME}-${stamp}.sql.gz"
tmp="$file.partial"

# --single-transaction: consistent snapshot without locking the live site (InnoDB).
mysqldump --single-transaction --quick --routines --triggers --no-tablespaces \
  --default-character-set=utf8mb4 "$DB_NAME" | gzip -9 > "$tmp"
mv "$tmp" "$file"

# Keep the last KEEP_DAYS days.
find "$BACKUP_DIR" -name "${DB_NAME}-*.sql.gz" -type f -mtime "+$((KEEP_DAYS - 1))" -delete
find "$BACKUP_DIR" -name '*.partial' -type f -mmin +120 -delete

echo "$(date '+%F %T') database backup ok: $file ($(du -h "$file" | cut -f1))"

# ── Photos ────────────────────────────────────────────────────
# Taken right after the database, so the two match. The app saves a photo's files before its database row,
# so a photo uploaded in between only leaves an unused file in the snapshot, never a missing one.
if [[ ! -d "$UPLOAD_DIR" ]]; then
  echo "$(date '+%F %T') photo backup skipped: $UPLOAD_DIR does not exist" >&2
  exit 0
fi

mkdir -p "$PHOTO_BACKUP_DIR"
rm -rf "$PHOTO_BACKUP_DIR"/*.partial   # left over from an interrupted run

shopt -s nullglob
snapshots=("$PHOTO_BACKUP_DIR"/20??-??-??_??????)   # dated names sort oldest → newest
shopt -u nullglob

snap="$PHOTO_BACKUP_DIR/$stamp"
link_dest=()
if (( ${#snapshots[@]} > 0 )); then
  link_dest=(--link-dest="${snapshots[-1]}")
fi

rsync -a --delete "${link_dest[@]}" "$UPLOAD_DIR/" "$snap.partial/"
mv "$snap.partial" "$snap"

# Keep the last KEEP_DAYS days (like the database dumps). The snapshot just made is always kept.
# Deleting a snapshot frees only the photos that no other snapshot still links to.
cutoff="$(date -d "$((KEEP_DAYS - 1)) days ago" +%Y-%m-%d)"
for old in "${snapshots[@]}"; do
  name="${old##*/}"
  if [[ "${name:0:10}" < "$cutoff" ]]; then
    rm -rf "$old"
  fi
done

photos=$(find "$snap" -type f -name '*.lg.webp' | wc -l)
echo "$(date '+%F %T') photo backup ok: $snap (${photos} photos; all photo snapshots use $(du -sh "$PHOTO_BACKUP_DIR" | cut -f1))"
