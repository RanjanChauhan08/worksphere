#!/bin/sh
# Restores a backup into a NEW database and checks it, so a bad restore never touches live data.
# Usage: PGHOST=... PGUSER=... PGPASSWORD=... ./restore.sh /backups/worksphere-<stamp>.dump [target_db]
set -eu
FILE="$1"
TARGET="${2:-worksphere_restore_check}"
sha256sum -c "$FILE.sha256"
dropdb --if-exists "$TARGET"
createdb "$TARGET"
pg_restore --no-owner --exit-on-error --dbname="$TARGET" "$FILE"
psql -v ON_ERROR_STOP=1 -d "$TARGET" -At <<'SQL'
SELECT 'migrations=' || count(*) FROM schema_migrations;
SELECT 'organizations=' || count(*) FROM organizations;
SELECT 'users=' || count(*) FROM users;
SELECT 'projects=' || count(*) FROM projects;
SELECT 'tasks=' || count(*) FROM tasks;
SELECT 'audit_events=' || count(*) FROM audit_events;
SQL
echo "Restore into $TARGET verified. To switch over, stop the app, rename databases, start the app."
