#!/usr/bin/env bash
# Sauvegarde nocturne de PostgreSQL -> fichier local + Cloudflare R2.
# Lancé par cron (voir ops/cron/onzscore.cron). Alerte #urgent en cas d'échec.
# shellcheck source-path=SCRIPTDIR
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source /opt/onzscore/ops.env
# shellcheck source=../lib/notify.sh
source "$SCRIPT_DIR/../lib/notify.sh"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/onzscore}"
LOCAL_RETENTION_DAYS="${LOCAL_RETENTION_DAYS:-3}"
REMOTE_RETENTION_DAYS="${REMOTE_RETENTION_DAYS:-14}"
RCLONE_REMOTE="${RCLONE_REMOTE:-r2:onzscore-backups}"
# Conteneur Postgres de PROD (projet compose onzscore-production)
PG_CONTAINER="${PG_CONTAINER:-onzscore-production-postgres-1}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/onzscore_${STAMP}.dump"

on_error() {
  notify urgent "🔴 Sauvegarde Postgres ÉCHOUÉE ($(hostname), ligne $1). Vérifie /var/log/onzscore/backup.log"
}
trap 'on_error $LINENO' ERR

mkdir -p "$BACKUP_DIR"
# Format custom (-Fc) : compressé, restaurable table par table.
docker exec -i "$PG_CONTAINER" sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-acl' > "$FILE"

# Un dump vide ou minuscule = échec silencieux à attraper.
SIZE=$(stat -c %s "$FILE")
if (( SIZE < 1024 )); then
  echo "Dump suspect : $SIZE octets" >&2
  false
fi
sha256sum "$FILE" > "$FILE.sha256"

rclone copy "$FILE" "$RCLONE_REMOTE/daily/" --s3-no-check-bucket
rclone copy "$FILE.sha256" "$RCLONE_REMOTE/daily/" --s3-no-check-bucket

# Rétention
find "$BACKUP_DIR" -name 'onzscore_*.dump*' -mtime +"$LOCAL_RETENTION_DAYS" -delete
rclone delete "$RCLONE_REMOTE/daily/" --min-age "${REMOTE_RETENTION_DAYS}d" --s3-no-check-bucket

HUMAN=$(numfmt --to=iec "$SIZE")
echo "$STAMP OK $HUMAN" > "$BACKUP_DIR/last_success"
echo "[$(date -Is)] backup OK $FILE ($HUMAN)"
