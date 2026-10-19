#!/usr/bin/env bash
# Commande FORCÉE de la clé SSH du CD (authorized_keys : command="…/ci-ssh-gate.sh").
# Même si la clé privée du CD fuitait, elle ne permet QUE ceci :
#   ssh deploy@serveur "deploy <staging|production> <sha40>"  < bundle.tgz
# Pas de shell, pas de tunnel, pas d'autre commande.
set -Eeuo pipefail

read -r -a ARGS <<< "${SSH_ORIGINAL_COMMAND:-}"

if [[ ${#ARGS[@]} -ne 3 || "${ARGS[0]}" != "deploy" ]]; then
  echo "refusé. usage: deploy <staging|production> <sha40>" >&2
  exit 2
fi

ENV_NAME="${ARGS[1]}"
SHA="${ARGS[2]}"
[[ "$ENV_NAME" =~ ^(staging|production)$ ]] || { echo "environnement refusé" >&2; exit 2; }
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "sha refusé" >&2; exit 2; }

TMP="$(mktemp /tmp/onzscore-bundle.XXXXXX)"
trap 'rm -f "$TMP"' EXIT

# Bundle lu sur stdin, plafonné à 50 Mo
head -c 52428800 > "$TMP"
[[ -s "$TMP" ]] || { echo "bundle vide" >&2; exit 2; }
gzip -t "$TMP" || { echo "bundle illisible" >&2; exit 2; }

/opt/onzscore/ops/deploy/deploy.sh "$ENV_NAME" "$SHA" "$TMP" 2>&1 | tee -a "/var/log/onzscore/deploy-$ENV_NAME.log"
exit "${PIPESTATUS[0]}"
