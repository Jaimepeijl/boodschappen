#!/usr/bin/env bash
# Builds the app and tests it in a separate project with its own port, empty database and backup
# folder, and removes that afterwards. The app on port 8090 and its data are not touched.
# Usage: run.sh browser [options for playwright] | scripts
# Both can run at the same time: each has its own project and port.
set -euo pipefail
cd "$(dirname "$0")/.."

part="${1:-}"
shift || true
case "$part" in
  browser) port=8097 ;;
  scripts) port=8096 ;;
  *) echo "Usage: run.sh browser [options for playwright] | scripts" >&2; exit 2 ;;
esac

# These win from .env. The tests and scripts pass them on to docker compose.
export COMPOSE_PROJECT_NAME="boodschappen-test-$part" APP_PORT="$port" POSTGRES_PASSWORD=alleen-om-te-testen RESET_USER=
BACKUP_DIR="$(mktemp -d)"
export BACKUP_DIR
# With BASE_URL the browser tests think that this is a real server, and skip most tests.
unset BASE_URL

cleanup() {
  local result=$?
  trap - EXIT
  if ((result != 0)); then
    mkdir -p e2e/test-logs
    docker compose logs --no-color >"e2e/test-logs/app-$part.log" 2>&1 || true
    echo "FAILED. Logs of the app: e2e/test-logs/app-$part.log" >&2
  fi
  docker compose down -v --rmi local >/dev/null 2>&1 || echo "Could not remove project $COMPOSE_PROJECT_NAME" >&2
  rm -rf "$BACKUP_DIR"
  exit "$result"
}
trap cleanup EXIT

browser() { # name of the folder for traces, options for playwright
  (cd e2e && npx playwright test --workers=4 --reporter=list --output="test-results/$1" "${@:2}")
}

[[ -d e2e/node_modules ]] || (cd e2e && npm ci)
(cd e2e && npx playwright install chromium webkit)
# What an interrupted run left behind.
docker compose down -v >/dev/null 2>&1 || true
docker compose up -d --build --wait

if [[ "$part" == browser ]]; then
  browser browser "$@"
else
  # Fills the database, so that there is something to restore.
  browser scripts groceries --project=android
  export BASE_URL="http://localhost:$APP_PORT"
  bash e2e/recovery.sh
  bash e2e/backup.sh
fi
