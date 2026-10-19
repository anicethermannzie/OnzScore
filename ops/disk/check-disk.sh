#!/usr/bin/env bash
# Alerte #urgent si le disque dépasse le seuil. Cron toutes les 15 min.
# (Remplacé à l'étape 3 par Prometheus/Alertmanager, garde-le comme filet de sécurité.)
# shellcheck source-path=SCRIPTDIR
set -Euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source /opt/onzscore/ops.env
# shellcheck source=../lib/notify.sh
source "$SCRIPT_DIR/../lib/notify.sh"

THRESHOLD="${DISK_ALERT_PERCENT:-80}"
STATE_FILE=/var/log/onzscore/disk_alerted

USED=$(df --output=pcent / | tail -1 | tr -dc '0-9')

if (( USED >= THRESHOLD )); then
  # Une seule alerte tant que le problème dure (pas de spam toutes les 15 min)
  if [[ ! -f "$STATE_FILE" ]]; then
    notify urgent "🟠 Disque à ${USED}% sur $(hostname). Piste : docker system prune -f ; vérifier /var/backups/onzscore"
    touch "$STATE_FILE"
  fi
else
  if [[ -f "$STATE_FILE" ]]; then
    notify rapport "✅ Disque revenu à ${USED}% sur $(hostname)"
    rm -f "$STATE_FILE"
  fi
fi
