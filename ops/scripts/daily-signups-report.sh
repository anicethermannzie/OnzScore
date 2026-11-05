#!/usr/bin/env bash
# Rapport quotidien des inscriptions -> Discord (webhook).
# Lancé par cron sous l'utilisateur deploy (voir ops/cron/onzscore.cron et docs/ops/daily-signups-report.md).
#
# Contenu : total de comptes, nouveaux comptes sur 24 h, total VIP, nouveaux VIP sur 24 h,
# pseudos (username) des nouveaux comptes. Jamais d'e-mail ni d'autre donnée personnelle.
#
# Usage : daily-signups-report.sh [--at-ny-hour H] [--dry-run] [--force]
#   --at-ny-hour H  ne fait rien (code 0) si l'heure à New York n'est pas H. Permet de lancer le
#                   cron à 12:00 ET 13:00 UTC : un seul des deux tombe à 8h New York, été comme hiver.
#   --dry-run       lit la base, affiche le message, n'envoie rien, n'écrit aucune trace.
#   --force         renvoie même si le rapport du jour est déjà parti.
#
# Codes de sortie : 0 envoyé (ou rien à faire) | 1 usage | 2 configuration/dépendance
#                   3 base injoignable ou réponse inattendue | 4 Discord injoignable ou refus.
#
# Variables (toutes optionnelles) :
#   REPORT_ENV    /opt/onzscore/ops/report.env   fichier contenant DISCORD_WEBHOOK_URL (droits 600)
#   PG_CONTAINER  onzscore-production-postgres-1 conteneur Postgres de PROD (comme backup-postgres.sh)
#   STATE_DIR     /var/log/onzscore              marqueurs « déjà envoyé » + verrou
#
# Le mot de passe de la base n'apparaît nulle part : psql tourne DANS le conteneur et lit
# POSTGRES_USER / POSTGRES_DB de son propre environnement (même méthode que backup-postgres.sh).
# L'URL du webhook n'est ni affichée, ni passée en argument (elle serait visible dans `ps`).
set -Eeuo pipefail

REPORT_ENV="${REPORT_ENV:-/opt/onzscore/ops/report.env}"
PG_CONTAINER="${PG_CONTAINER:-onzscore-production-postgres-1}"
STATE_DIR="${STATE_DIR:-/var/log/onzscore}"
MAX_NAMES=40

AT_HOUR=""
DRY_RUN=0
FORCE=0

log() { printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { local code="$1"; shift; log "ERREUR: $*" >&2; exit "$code"; }

while (( $# )); do
  case "$1" in
    --at-ny-hour)
      [[ $# -ge 2 && "$2" =~ ^([0-9]|1[0-9]|2[0-3])$ ]] || die 1 "--at-ny-hour attend une heure 0-23"
      AT_HOUR=$((10#$2)); shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --force)   FORCE=1; shift ;;
    *) die 1 "option inconnue : $1 (voir l'en-tête du script)" ;;
  esac
done

for bin in docker jq curl flock; do
  command -v "$bin" >/dev/null 2>&1 || die 2 "commande requise introuvable : $bin"
done

# --- Garde d'heure (DST) --------------------------------------------------------------------
NY_DATE="$(TZ=America/New_York date +%F)"
if [[ -n "$AT_HOUR" ]]; then
  NY_HOUR=$((10#$(TZ=America/New_York date +%H)))
  (( NY_HOUR == AT_HOUR )) || exit 0
fi

# --- Verrou + marqueur anti-doublon ----------------------------------------------------------
# Le marqueur n'est écrit qu'APRÈS un envoi réussi : un échec reste donc relançable, un succès
# ne l'est pas (sauf --force). Le verrou évite deux exécutions simultanées.
MARKER="$STATE_DIR/daily-signups-report.$NY_DATE.sent"
if (( ! DRY_RUN )); then
  [[ -d "$STATE_DIR" && -w "$STATE_DIR" ]] || die 2 "dossier d'état absent ou non inscriptible : $STATE_DIR"
  exec 9>"$STATE_DIR/daily-signups-report.lock"
  flock -n 9 || die 2 "une autre exécution est déjà en cours"
  if (( ! FORCE )) && [[ -e "$MARKER" ]]; then
    log "rapport du $NY_DATE déjà envoyé, rien à faire (--force pour renvoyer)"
    exit 0
  fi
fi

# --- Webhook (lu sans être exécuté ni affiché) ------------------------------------------------
WEBHOOK_URL=""
if (( ! DRY_RUN )); then
  [[ -f "$REPORT_ENV" ]] || die 2 "fichier de configuration introuvable : $REPORT_ENV (voir ops/report.env.example)"
  perms="$(stat -c %a "$REPORT_ENV")"
  [[ "$perms" == "600" || "$perms" == "400" ]] \
    || die 2 "$REPORT_ENV a les droits $perms : refus de lire un secret lisible par d'autres (chmod 600)"
  WEBHOOK_URL="$(sed -n 's/^DISCORD_WEBHOOK_URL=//p' "$REPORT_ENV" | tail -n 1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/")"
  [[ -n "$WEBHOOK_URL" ]] || die 2 "DISCORD_WEBHOOK_URL est vide ou absente de $REPORT_ENV"
  # Évite d'envoyer des données à autre chose qu'un webhook Discord (faute de frappe, fichier détourné).
  [[ "$WEBHOOK_URL" =~ ^https://(discord|discordapp)\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+$ ]] \
    || die 2 "DISCORD_WEBHOOK_URL n'a pas la forme d'un webhook Discord (https://discord.com/api/webhooks/ID/TOKEN)"
fi

# --- Lecture de la base (lecture seule) ---------------------------------------------------------
# "VIP" = même règle que l'application (entitlements.planFor) : users.plan = 'vip' OU un pass non
# révoqué non expiré. L'essai gratuit de 3 jours n'est PAS compté. Un « nouveau VIP » est un compte
# actuellement VIP dont le tout premier octroi (abonnement hors 'incomplete', ou pass) date de moins
# de 24 h : un renouvellement n'est pas un nouveau VIP.
read -r -d '' SQL <<'SQL' || true
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
WITH vip AS (
  SELECT u.id FROM users u
  WHERE u.plan = 'vip'
     OR EXISTS (SELECT 1 FROM vip_passes p
                WHERE p.user_id = u.id AND p.revoked_at IS NULL AND p.ends_at > NOW())
), first_grant AS (
  SELECT user_id, MIN(created_at) AS at FROM (
    SELECT user_id, created_at FROM subscriptions WHERE status <> 'incomplete'
    UNION ALL
    SELECT user_id, created_at FROM vip_passes
  ) g GROUP BY user_id
)
SELECT 'S',
  (SELECT count(*) FROM users),
  (SELECT count(*) FROM users WHERE created_at >= NOW() - INTERVAL '24 hours'),
  (SELECT count(*) FROM vip),
  (SELECT count(*) FROM first_grant f JOIN vip ON vip.id = f.user_id
    WHERE f.at >= NOW() - INTERVAL '24 hours');
SELECT 'U', username FROM users
 WHERE created_at >= NOW() - INTERVAL '24 hours'
 ORDER BY created_at, id;
COMMIT;
SQL

ERR_FILE="$(mktemp)"
PAYLOAD_FILE="$(mktemp)"   # mktemp crée en 0600
trap 'rm -f "$ERR_FILE" "$PAYLOAD_FILE"' EXIT

# PGOPTIONS : second garde-fou, la session entière est en lecture seule même si le SQL change.
if ! DB_OUT="$(printf '%s\n' "$SQL" | docker exec -i -e PGOPTIONS='-c default_transaction_read_only=on' \
      "$PG_CONTAINER" sh -c 'psql -X -q -v ON_ERROR_STOP=1 -A -t -F "|" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
      2>"$ERR_FILE")"; then
  die 3 "lecture de la base impossible via le conteneur $PG_CONTAINER : $(head -n 3 "$ERR_FILE" | tr '\n' ' ')"
fi

SUMMARY="$(printf '%s\n' "$DB_OUT" | grep '^S|' || true)"
[[ "$SUMMARY" =~ ^S\|([0-9]+)\|([0-9]+)\|([0-9]+)\|([0-9]+)$ ]] \
  || die 3 "réponse inattendue de la base (ligne de synthèse absente ou mal formée)"
TOTAL="${BASH_REMATCH[1]}"; NEW_USERS="${BASH_REMATCH[2]}"; VIP_TOTAL="${BASH_REMATCH[3]}"; NEW_VIP="${BASH_REMATCH[4]}"

# Pseudos : l'application n'accepte que de l'alphanumérique, on retire quand même tout le reste
# (anciennes données, backticks, mentions) avant de les mettre dans un message Discord.
NAMES=()
while IFS= read -r line; do
  name="$(printf '%s' "${line#U|}" | tr -cd 'A-Za-z0-9_.-')"
  if [[ -n "$name" ]]; then NAMES+=("$name"); fi
done < <(printf '%s\n' "$DB_OUT" | grep '^U|' || true)

# --- Message ------------------------------------------------------------------------------------------
if (( ${#NAMES[@]} == 0 )); then
  NAMES_LINE="aucun"
else
  shown=("${NAMES[@]:0:MAX_NAMES}")
  NAMES_LINE=""
  for name in "${shown[@]}"; do NAMES_LINE+="\`${name}\`, "; done
  NAMES_LINE="${NAMES_LINE%, }"
  if (( ${#NAMES[@]} > MAX_NAMES )); then NAMES_LINE+=" … et $(( ${#NAMES[@]} - MAX_NAMES )) autres"; fi
fi

MESSAGE="$(printf '📊 **OnzScore — inscriptions du %s**\nComptes : **%s** au total (+%s sur 24 h)\nVIP : **%s** au total (+%s sur 24 h)\nNouveaux pseudos : %s' \
  "$NY_DATE" "$TOTAL" "$NEW_USERS" "$VIP_TOTAL" "$NEW_VIP" "$NAMES_LINE")"

if (( DRY_RUN )); then
  printf '%s\n' "$MESSAGE"
  exit 0
fi

# --- Envoi ---------------------------------------------------------------------------------------------
# allowed_mentions vide : aucun @ du message ne peut notifier quelqu'un.
jq -n --arg c "$MESSAGE" '{content: $c, allowed_mentions: {parse: []}}' > "$PAYLOAD_FILE"

# L'URL passe par la config lue sur stdin (-K -) et le message par un fichier 0600 : rien dans `ps`.
if ! printf 'url = "%s"\n' "$WEBHOOK_URL" | curl -fsS -K - -X POST -H 'Content-Type: application/json' \
      --data "@$PAYLOAD_FILE" -o /dev/null --connect-timeout 10 --max-time 20 --retry 2 --retry-delay 5 \
      2>"$ERR_FILE"; then
  # Ceinture et bretelles : si curl citait un jour l'URL dans son message, on la masque.
  die 4 "envoi Discord échoué : $(sed 's#https\?://[^ ]*#<url masquée>#g' "$ERR_FILE" | head -n 3 | tr '\n' ' ')"
fi

: > "$MARKER"
find "$STATE_DIR" -maxdepth 1 -name 'daily-signups-report.*.sent' -mtime +14 -delete 2>/dev/null || true
log "rapport $NY_DATE envoyé : ${TOTAL} comptes (+${NEW_USERS}), ${VIP_TOTAL} VIP (+${NEW_VIP})"
