#!/usr/bin/env bash
# Checks that data survives new containers and that the app recovers after a database failure.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE_URL="${BASE_URL:-http://localhost:8090}"
compose() { docker compose -f deploy/compose.yaml "$@"; }
fail() { echo "Herstel MISLUKT: $1" >&2; exit 1; }
installed_at() {
  curl -fsS "$BASE_URL/api/status" | sed -E 's/.*"installedAt":"([^"]+)".*/\1/'
}
wait_for_readiness() { # expected status, max seconds
  local deadline=$((SECONDS + $2))
  until [[ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "$BASE_URL/actuator/health/readiness")" == "$1" ]]; do
    ((SECONDS < deadline)) || return 1
    sleep 1
  done
}

before="$(installed_at)"
[[ "$before" == 20* ]] || fail "geen installatiedatum gevonden"

# Never use "down -v": that deletes the data.
compose down
compose up -d --wait
[[ "$(installed_at)" == "$before" ]] || fail "gegevens veranderd na nieuwe containers"

app="$(compose ps -q app)"
started="$(docker inspect -f '{{.State.StartedAt}}' "$app")"
trap 'compose start postgres >/dev/null' EXIT
compose stop postgres
wait_for_readiness 503 30 || fail "uitval van de database niet binnen 30 seconden gemeld"
curl -s -m 5 -o /dev/null "$BASE_URL/api/status" || fail "app geeft bij databasestoring niet binnen 5 seconden antwoord"
compose start postgres
wait_for_readiness 200 60 || fail "app niet binnen 60 seconden hersteld"
[[ "$(docker inspect -f '{{.State.StartedAt}}' "$app")" == "$started" ]] || fail "app is herstart"
[[ "$(installed_at)" == "$before" ]] || fail "gegevens veranderd na databasestoring"

echo "Herstel OK"
