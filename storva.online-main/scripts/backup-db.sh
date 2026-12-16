#!/usr/bin/env bash
set -euo pipefail

# STORVA PostgreSQL backup script
# Usage:
#   SUPABASE_DB_URL="postgresql://postgres:..." ./scripts/backup-db.sh
# Optional:
#   BACKUP_DIR=./backups RETENTION_DAYS=30 ./scripts/backup-db.sh

DB_URL="${SUPABASE_DB_URL:-${DATABASE_URL:-}}"
if [[ -z "$DB_URL" ]]; then
  echo "Error: Set SUPABASE_DB_URL (or DATABASE_URL) before running backups." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%d-%H%M%SZ)"
OUT_FILE="$BACKUP_DIR/storva-$TIMESTAMP.dump"

mkdir -p "$BACKUP_DIR"

echo "Creating compressed backup at $OUT_FILE ..."
pg_dump --format=custom --no-owner --no-privileges --dbname="$DB_URL" --file="$OUT_FILE"

echo "Pruned backups older than $RETENTION_DAYS days ..."
find "$BACKUP_DIR" -type f -name 'storva-*.dump' -mtime +"$RETENTION_DAYS" -delete || true

echo "Backup complete: $OUT_FILE"
echo "Restore command example:"
echo "  pg_restore --clean --if-exists --no-owner --dbname=\"\$SUPABASE_DB_URL\" \"$OUT_FILE\""
