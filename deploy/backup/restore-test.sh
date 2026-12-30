#!/usr/bin/env bash
# Tries out a backup in a temporary database. The app and its data are not touched.
set -euo pipefail
stop() { echo "$1" >&2; exit 1; }
here="$(cd "$(dirname "$0")" && pwd)"
file="${1:-$(ls -t "$here"/../../backups/*.dump 2>/dev/null | head -1 || true)}"
[[ -s "$file" ]] || stop "Geen back-up gevonden${file:+: $file}"

name="waterpeijl-hersteltest-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1' EXIT
docker run -d --name "$name" --network none --tmpfs /var/lib/postgresql \
  -e POSTGRES_USER=boodschappen -e POSTGRES_HOST_AUTH_METHOD=trust \
  "$(sed -n 's/^ *image: *\(postgres:.*\)$/\1/p' "$here/../../compose.yaml" | head -1)" >/dev/null
tries=0
# While it is being set up, the database does not answer on this address yet.
until docker exec "$name" pg_isready -q -h 127.0.0.1 -U boodschappen; do
  ((++tries < 60)) || stop "De testdatabase start niet."
  sleep 1
done
docker exec -i "$name" pg_restore -h 127.0.0.1 -U boodschappen -d boodschappen --single-transaction --exit-on-error <"$file" ||
  stop "Deze back-up is NIET goed: $(basename "$file")"
echo "Goede back-up: $(basename "$file")"
docker exec -i "$name" psql -h 127.0.0.1 -U boodschappen -At <"$here/aantallen.sql"
