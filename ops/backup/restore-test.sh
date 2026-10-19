#!/usr/bin/env bash
# Test de restauration hebdomadaire : une sauvegarde jamais restaurée n'est pas une sauvegarde.
# Restaure le dernier dump dans un Postgres jetable, vérifie les tables clés, puis détruit tout.
# shellcheck source-path=SCRIPTDIR
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source /opt/onzscore/ops.env
# shellcheck source=../lib/notify.sh
source "$SCRIPT_DIR/../lib/notify.sh"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/onzscore}"
PG_IMAGE="${PG_IMAGE:-postgres:16-alpine}"
CONTAINER="onzscore-restore-test"
# Tables qui DOIVENT exister après restauration (celles créées par
# backend/auth-service/migrations : utilisateurs, sessions, abonnements)
REQUIRED_TABLES="${REQUIRED_TABLES:-users auth_sessions subscriptions}"

cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; }
trap cleanup EXIT
trap 'notify urgent "🔴 Test de restauration ÉCHOUÉ ($(hostname), ligne $LINENO). Tes sauvegardes ne sont peut-être pas utilisables."' ERR

LATEST=$(find "$BACKUP_DIR" -maxdepth 1 -name "onzscore_*.dump" -printf "%T@ %p\n" 2>/dev/null | sort -rn | head -n1 | cut -d" " -f2-)
[[ -n "$LATEST" ]] || { echo "Aucun dump trouvé" >&2; false; }
sha256sum -c "$LATEST.sha256" >/dev/null

cleanup
docker run -d --name "$CONTAINER" --network none \
  -e POSTGRES_PASSWORD=restoretest -e POSTGRES_DB=restore \
  --memory 512m "$PG_IMAGE" >/dev/null

for _ in $(seq 1 30); do
  docker exec "$CONTAINER" pg_isready -U postgres -d restore >/dev/null 2>&1 && break
  sleep 2
done

docker exec -i "$CONTAINER" pg_restore -U postgres -d restore --no-owner --no-acl < "$LATEST"

REPORT=""
for t in $REQUIRED_TABLES; do
  n=$(docker exec "$CONTAINER" psql -U postgres -d restore -tAc "SELECT count(*) FROM public.\"$t\"")
  REPORT+="$t=$n "
done

notify rapport "✅ Test de restauration OK — $(basename "$LATEST") — ${REPORT}"
echo "[$(date -Is)] restore test OK: $REPORT"
