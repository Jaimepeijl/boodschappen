#!/usr/bin/env bash
# Puts a backup back in the app. Everything that is in the app now is replaced.
set -euo pipefail
stop() { echo "$1" >&2; exit 1; }
[[ $# == 1 ]] || stop "Gebruik: deploy/backup/restore.sh backups/<bestand>"
[[ -s "$1" ]] || stop "Dit bestand bestaat niet of is leeg: $1"
file="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
cd "$(dirname "$0")/../.."

# Not waiting for "backup": when backups fail it is unhealthy, and that is when this is needed.
{ docker compose up -d --wait postgres && docker compose up -d backup; } >/dev/null 2>&1 || stop "De database start niet. Kijk met: docker compose logs postgres"
# Without input, because otherwise it swallows the answer to the question below.
in_backup() { docker compose exec -T backup "$@" </dev/null; }
sql=/tmp/terugzetten.sql
trap 'in_backup rm -f "$sql" /tmp/terugzetten.dump' EXIT
docker compose exec -T backup sh -c "cat > /tmp/terugzetten.dump" <"$file"
in_backup bash -euc "
  { echo 'drop schema public cascade; create schema public authorization pg_database_owner; grant usage on schema public to public;'
    pg_restore -f - /tmp/terugzetten.dump; } > $sql" 2>/dev/null ||
  stop "Dit bestand is geen hele back-up. Er is niets veranderd."

echo "Nu in de app: $(in_backup psql -Atf /usr/local/backup/aantallen.sql 2>/dev/null || echo 'nog niets')"
echo "Dit wordt vervangen door: $(basename "$file")"
echo "Iedereen moet daarna opnieuw inloggen."
read -r -p "Typ terugzetten om door te gaan: " answer
[[ "$answer" == terugzetten ]] || stop "Er is niets veranderd."

if made="$(in_backup backup.sh nu)"; then
  echo "Back-up van nu: $made"
else
  echo "Van de gegevens van nu kan geen back-up worden gemaakt. Is de schijf vol? Kijk dan eerst met: df -h /"
  echo "Ga je door, dan ben je de gegevens van nu echt kwijt."
  read -r -p "Typ toch om zonder back-up door te gaan: " answer
  [[ "$answer" == toch ]] || stop "Er is niets veranderd."
fi
trap 'in_backup rm -f "$sql" /tmp/terugzetten.dump; docker compose start app >/dev/null 2>&1' EXIT
docker compose stop app >/dev/null 2>&1
# All or nothing: after an error the old data is still there.
in_backup psql -q -X -v ON_ERROR_STOP=1 --single-transaction -o /dev/null -f "$sql" ||
  stop "Terugzetten is mislukt. De oude gegevens staan er nog."
docker compose up -d --wait app >/dev/null 2>&1 || stop "De app start niet. Kijk met: docker compose logs app"
echo "Klaar. Nu in de app: $(in_backup psql -Atf /usr/local/backup/aantallen.sql)"
