#!/bin/sh
# Takes a compressed, consistent PostgreSQL backup and deletes backups older than the retention period.
# Usage: PGHOST=... PGUSER=... PGPASSWORD=... PGDATABASE=... ./backup.sh [/backups]
set -eu
DIR="${1:-/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$DIR/worksphere-$STAMP.dump"
mkdir -p "$DIR"
# Custom format: compressed, and pg_restore can restore selected tables if needed.
pg_dump --format=custom --compress=6 --no-owner --file="$FILE.partial"
mv "$FILE.partial" "$FILE"                     # never leave a half-written file named like a backup
sha256sum "$FILE" > "$FILE.sha256"
find "$DIR" -name 'worksphere-*.dump*' -mtime +"$RETENTION_DAYS" -delete
echo "{\"event\":\"backup_complete\",\"file\":\"$(basename "$FILE")\",\"bytes\":$(wc -c < "$FILE")}"
