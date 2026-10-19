#!/usr/bin/env bash
# Déploie une version d'OnzScore sur le serveur, avec rollback automatique.
#
#   deploy.sh <staging|production> <sha40> <bundle.tgz>
#
# Le bundle (envoyé par le CD) contient docker-compose.yml, deploy/ et les fichiers
# de config référencés par le compose (ex. nginx/). Les secrets ne voyagent JAMAIS
# dans le bundle : ils vivent sur le serveur dans /opt/onzscore/<env>/shared/ et
# /opt/onzscore/<env>/compose.env, et sont superposés à chaque release.
#
# Étapes : extraire -> superposer les secrets -> pull des images du SHA ->
#          up --wait (healthchecks) -> smoke test -> bascule du lien "current".
# Si une étape échoue : on relance la release précédente et on alerte #urgent.
# shellcheck source-path=SCRIPTDIR
set -Eeuo pipefail

ENV_NAME="${1:?environnement manquant}"
SHA="${2:?sha manquant}"
BUNDLE="${3:?bundle manquant}"

[[ "$ENV_NAME" =~ ^(staging|production)$ ]] || { echo "environnement invalide: $ENV_NAME" >&2; exit 2; }
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "sha invalide: $SHA" >&2; exit 2; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
[[ -f /opt/onzscore/ops.env ]] && source /opt/onzscore/ops.env
# shellcheck source=../lib/notify.sh
source "$SCRIPT_DIR/../lib/notify.sh"

ROOT="${ONZSCORE_ROOT:-/opt/onzscore}"
BASE="$ROOT/$ENV_NAME"
RELEASES="$BASE/releases"
REL="$RELEASES/$SHA"
KEEP_RELEASES="${KEEP_RELEASES:-5}"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-240}"
SHORT="${SHA:0:7}"

[[ -f "$BASE/compose.env" ]] || { echo "manque $BASE/compose.env" >&2; exit 3; }
mkdir -p "$RELEASES"

# Un seul déploiement à la fois par environnement
exec 9>"$BASE/.deploy.lock"
flock -n 9 || { echo "un déploiement $ENV_NAME est déjà en cours" >&2; exit 4; }

PREV=""
if [[ -L "$BASE/current" ]]; then
  PREV="$(readlink -f "$BASE/current")"
  [[ "$PREV" == "$REL" ]] && PREV=""   # redéploiement du même SHA : pas de "précédent" utile
fi

compose() {
  # $1 = dossier de release, $2 = tag d'image, puis les arguments compose
  local dir="$1" tag="$2"; shift 2
  (cd "$dir" && IMAGE_TAG="$tag" docker compose \
      -p "onzscore-$ENV_NAME" \
      --env-file "$BASE/compose.env" \
      -f docker-compose.yml \
      -f deploy/docker-compose.prod.yml \
      -f deploy/docker-compose.images.yml \
      "$@")
}

smoke_test() {
  local port code
  port="$(grep -E '^NGINX_HOST_PORT=' "$BASE/compose.env" | cut -d= -f2)"
  for _ in $(seq 1 10); do
    code="$(curl -s -o /dev/null -w '%{http_code}' -m 5 "http://127.0.0.1:${port}/" || echo 000)"
    if [[ "$code" =~ ^[234] ]]; then echo "smoke test OK (HTTP $code)"; return 0; fi
    sleep 3
  done
  echo "smoke test KO (dernier code HTTP: $code)" >&2
  return 1
}

rollback() {
  if [[ -z "$PREV" ]]; then
    notify urgent "🔴 Déploiement $ENV_NAME \`$SHORT\` ÉCHOUÉ et aucune version précédente pour rollback. Intervention manuelle."
    return 1
  fi
  local prev_sha; prev_sha="$(basename "$PREV")"
  echo "rollback vers ${prev_sha:0:7}…" >&2
  if compose "$PREV" "$prev_sha" up -d --no-build --remove-orphans --wait --wait-timeout "$WAIT_TIMEOUT"; then
    notify urgent "🟠 Déploiement $ENV_NAME \`$SHORT\` ÉCHOUÉ → rollback automatique vers \`${prev_sha:0:7}\` réussi."
  else
    notify urgent "🔴 Déploiement $ENV_NAME \`$SHORT\` ÉCHOUÉ ET rollback vers \`${prev_sha:0:7}\` ÉCHOUÉ. Site possiblement down."
  fi
  return 1
}

trap 'notify urgent "🔴 Déploiement $ENV_NAME \`$SHORT\` interrompu (erreur ligne $LINENO). Voir /var/log/onzscore/deploy-$ENV_NAME.log"' ERR

echo "== déploiement $ENV_NAME $SHORT =="

# 1. Extraire la release
rm -rf "$REL" && mkdir -p "$REL"
tar -xzf "$BUNDLE" -C "$REL"
for f in docker-compose.yml deploy/docker-compose.prod.yml deploy/docker-compose.images.yml; do
  [[ -f "$REL/$f" ]] || { echo "bundle incomplet : $f absent" >&2; exit 5; }
done

# 2. Superposer les fichiers secrets propres à l'environnement (ex. backend/auth-service/.env)
if [[ -d "$BASE/shared" ]]; then
  cp -a "$BASE/shared/." "$REL/"
fi

# 3. Valider la config puis tirer les images du commit
compose "$REL" "$SHA" config --quiet
if ! compose "$REL" "$SHA" pull --quiet; then
  notify urgent "🔴 Déploiement $ENV_NAME \`$SHORT\` : images introuvables sur GHCR (build raté ou docker login manquant). Rien n'a changé."
  exit 6
fi

# 4. Démarrer et attendre que tous les healthchecks passent, puis smoke test
if compose "$REL" "$SHA" up -d --no-build --remove-orphans --wait --wait-timeout "$WAIT_TIMEOUT" && smoke_test; then
  trap - ERR
  ln -sfn "$REL" "$BASE/current"
  notify rapport "✅ Déployé sur $ENV_NAME : \`$SHORT\`"
  # 5. Garder les N dernières releases
  # shellcheck disable=SC2012
  ls -1dt "$RELEASES"/*/ 2>/dev/null | tail -n +"$((KEEP_RELEASES + 1))" | while read -r old; do
    [[ "$(readlink -f "$old")" == "$(readlink -f "$BASE/current")" ]] || rm -rf "$old"
  done
  echo "== OK =="
  exit 0
fi

echo "échec : état des conteneurs" >&2
compose "$REL" "$SHA" ps >&2 || true
trap - ERR
rollback || true
exit 1
