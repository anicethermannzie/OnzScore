#!/usr/bin/env bash
# Envoie un message dans un salon Discord via webhook.
# Usage : notify <rapport|urgent> "message"
# Variables attendues (dans /opt/onzscore/ops.env) :
#   DISCORD_WEBHOOK_RAPPORT, DISCORD_WEBHOOK_URGENT

notify() {
  local channel="$1"; shift
  local message="$*"
  local url=""
  case "$channel" in
    rapport) url="${DISCORD_WEBHOOK_RAPPORT:-}" ;;
    urgent)  url="${DISCORD_WEBHOOK_URGENT:-}" ;;
  esac
  if [[ -z "$url" ]]; then
    echo "[notify:$channel] $message"
    return 0
  fi
  local payload
  payload=$(jq -n --arg c "$message" '{content: $c}')
  curl -fsS -m 10 -H "Content-Type: application/json" -d "$payload" "$url" >/dev/null \
    || echo "[notify] échec d'envoi Discord ($channel)" >&2
}
