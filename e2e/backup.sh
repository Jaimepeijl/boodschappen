#!/usr/bin/env bash
# Checks backups against the running app. Restoring only happens in a separate project with its own
# port, volume and folder; the database of the app itself is only read.
set -euo pipefail
cd "$(dirname "$0")/.."

URL="${BASE_URL:-http://localhost:8090}"
OTHER_URL=http://localhost:8098
WORK="$(mktemp -d)"
BACKUPS="${BACKUP_DIR:-backups}"
mkdir "$WORK/backups"
hand="" list=""
fail() { echo "Back-up MISLUKT: $1" >&2; exit 1; }
ok() { echo "  ok: $1"; }
other() { in_other docker compose "$@"; }
in_other() { COMPOSE_PROJECT_NAME=wpherstel APP_PORT=8098 BACKUP_DIR="$WORK/backups" "$@"; }

cleanup() {
  other down >/dev/null 2>&1 || true
  docker volume rm wpherstel_postgres-data >/dev/null 2>&1 || true
  docker rmi wpherstel-app >/dev/null 2>&1 || true
  [[ -z "$list" ]] || api "$URL" -X DELETE "/api/lists/$list" >/dev/null || true
  [[ -z "$hand" ]] || rm -f "$BACKUPS/$hand"
  rm -rf "$WORK"
}
trap cleanup EXIT

api() { # address, options for curl, path
  local url="$1" jar="$WORK/${1##*:}.cookies" path="${*: -1}"
  touch "$jar"
  curl -fsS -b "$jar" -c "$jar" -H 'Content-Type: application/json' \
    -H "X-XSRF-TOKEN: $(awk '$6 == "XSRF-TOKEN" { print $7 }' "$jar")" "${@:2:$#-2}" "$url$path"
}
login() {
  api "$1" /api/session >/dev/null
  api "$1" -d '{"username":"beheerder","password":"alleen-om-te-testen"}' /api/login >/dev/null
  api "$1" /api/session | grep -q '"username":"beheerder"' || return 1
}
sql() { "$@" exec -T postgres psql -U boodschappen -d boodschappen -Atc "$(cat deploy/backup/aantallen.sql)"; }

echo "Bewaren"
docker compose exec -T -e BACKUPS=/tmp/oud backup bash -euc '
  rm -rf /tmp/oud; mkdir /tmp/oud; cd /tmp/oud
  for i in $(seq -w 1 12); do touch dag-2026-01-$i.dump; done
  for i in $(seq -w 1 8); do touch week-2026-$i.dump; done
  for i in $(seq -w 1 9); do touch maand-2026-$i.dump; done
  for i in $(seq -w 1 7); do touch hand-2026-01-01-12000$i.dump; done
  touch iets-anders.txt
  backup.sh opruimen; ls' >"$WORK/kept"
expected="$(printf 'dag-2026-01-%02d.dump\n' 6 7 8 9 10 11 12; printf 'hand-2026-01-01-12000%d.dump\n' 3 4 5 6 7
  echo iets-anders.txt; printf 'maand-2026-%d.dump\n' 4 5 6 7 8 9; printf 'week-2026-%d.dump\n' 5 6 7 8)"
[[ "$(cat "$WORK/kept")" == "$expected" ]] || fail "verkeerde back-ups bewaard: $(tr '\n' ' ' <"$WORK/kept")"
ok "de nieuwste 7 dagen, 4 weken, 6 maanden en 5 met de hand"

echo "Maken"
login "$URL" || fail "inloggen lukt niet; draai eerst de browsertests"
list="$(api "$URL" -d '{"name":"Back-uptest","type":"BOODSCHAPPEN","sharedWithHousehold":true}' /api/lists | sed -E 's/.*"id":"([^"]+)".*/\1/')"
hand="$(docker compose exec -T backup backup.sh nu | tail -1)"
[[ "$hand" == hand-*.dump && -s "$BACKUPS/$hand" ]] || fail "geen back-up gemaakt"
numbers="$(sql docker compose)"
[[ "$(ls -l "$BACKUPS/$hand" | cut -c1-10)" == "-rw-------" ]] || fail "anderen kunnen de back-up lezen"
bash deploy/backup/restore-test.sh "$BACKUPS/$hand" >"$WORK/test"
grep -qF "$numbers" "$WORK/test" || fail "andere aantallen: $numbers / $(cat "$WORK/test")"
docker ps -a --format '{{.Names}}' | grep -q waterpeijl-hersteltest && fail "de testdatabase staat er nog"
ok "proef terugzetten geeft dezelfde aantallen: $numbers"

echo "Terugzetten in een lege app"
other up -d --build --wait >"$WORK/up" 2>&1 || { cat "$WORK/up"; fail "tweede app start niet"; }
app="$(other ps -q app)"
started() { docker inspect -f '{{.State.StartedAt}}' "$app"; }
before="$(started)"
: >"$WORK/leeg.dump"
head -c "$(($(wc -c <"$BACKUPS/$hand") * 9 / 10))" "$BACKUPS/$hand" >"$WORK/half.dump"
for bad in leeg half; do
  echo terugzetten | in_other bash deploy/backup/restore.sh "$WORK/$bad.dump" >/dev/null 2>&1 && fail "$bad bestand geaccepteerd"
done
echo ja | in_other bash deploy/backup/restore.sh "$BACKUPS/$hand" >/dev/null 2>&1 && fail "teruggezet zonder bevestiging"
[[ "$(started)" == "$before" ]] || fail "app gestopt voor een bestand dat niet deugt"
ok "een leeg of half bestand raakt niets aan"
echo terugzetten | in_other bash deploy/backup/restore.sh "$BACKUPS/$hand" >"$WORK/restore" 2>&1 || { cat "$WORK/restore"; fail "terugzetten"; }
login "$OTHER_URL" || fail "inloggen lukt niet na terugzetten"
api "$OTHER_URL" "/api/lists/$list" | grep -q 'Back-uptest' || fail "de lijst is niet terug"
[[ "$(sql other)" == "$numbers" ]] || fail "andere aantallen na terugzetten: $(sql other)"
baby='select count(*), md5(string_agg(e::text, e.id::text order by e.id)) from baby_entry e'
entries() { "$@" exec -T postgres psql -U boodschappen -Atc "$baby"; }
[[ "$(entries other)" == "$(entries docker compose)" ]] || fail "andere babyregistraties na terugzetten"
ls "$WORK/backups" | grep -q '^hand-' || fail "geen back-up gemaakt voor het terugzetten"
version='select max(version::int) from flyway_schema_history where success'
[[ "$(other exec -T postgres psql -U boodschappen -Atc "$version")" == "$(docker compose exec -T postgres psql -U boodschappen -Atc "$version")" ]] ||
  fail "andere versie van de database"
echo terugzetten | in_other bash deploy/backup/restore.sh "$BACKUPS/$hand" >/dev/null 2>&1 || fail "een tweede keer terugzetten"
ok "alles is terug"

echo "Terugzetten als de database beschadigd is"
other exec -T postgres psql -q -U boodschappen -c "create table kapot (x int); update pg_class set relnamespace = 1 where relname = 'kapot'"
# The nightly backups have failed too, so the container is not healthy.
rm "$WORK/backups"/*.dump
other up -d --force-recreate backup >/dev/null 2>&1
other exec -T backup backup.sh nu >/dev/null 2>&1 && fail "een beschadigde database geeft geen fout"
app="$(other ps -q app)" before="$(started)"
echo terugzetten | in_other bash deploy/backup/restore.sh "$BACKUPS/$hand" >"$WORK/restore" 2>&1 && fail "vervangt alles zonder back-up van nu"
[[ "$(started)" == "$before" ]] || fail "app gestopt zonder back-up van nu"
grep -q "geen back-up" "$WORK/restore" || { cat "$WORK/restore"; fail "geen uitleg"; }
printf 'terugzetten\ntoch\n' | in_other bash deploy/backup/restore.sh "$BACKUPS/$hand" >"$WORK/restore" 2>&1 || { cat "$WORK/restore"; fail "een beschadigde database is niet te herstellen"; }
[[ "$(sql other)" == "$numbers" ]] || fail "andere aantallen na herstel"
other exec -T backup sh -c 'ls /tmp/terugzetten*' >/dev/null 2>&1 && fail "gegevens blijven achter in de container"
other exec -T backup backup.sh dagelijks >/dev/null
ok "kan, maar alleen na een extra bevestiging"

echo "Mislukken"
files="$(ls -A "$WORK/backups")"
other stop postgres >/dev/null 2>&1
other exec -T backup backup.sh nu >/dev/null 2>&1 && fail "een mislukte back-up geeft geen fout"
[[ "$(ls -A "$WORK/backups")" == "$files" ]] || fail "een mislukte back-up laat iets achter of ruimt op"
ok "zonder database blijft alles zoals het was"

echo "Mac"
mac() { MAP="$WORK/mac" bash deploy/mac/backup-ophalen.sh uitpakken; }
tar -C "$WORK/backups" -cf "$WORK/alles.tar" .
head -c "$(($(wc -c <"$WORK/alles.tar") / 2))" "$WORK/alles.tar" >"$WORK/half.tar"
mac <"$WORK/half.tar" >/dev/null 2>&1 && fail "een halve overdracht geeft geen fout"
[[ -z "$(ls -A "$WORK/mac")" ]] || fail "een halve overdracht laat iets achter"
mac <"$WORK/alles.tar" >/dev/null || fail "uitpakken"
[[ "$(ls -A "$WORK/mac")" == "$files" ]] || fail "niet alles is op de Mac"
touch -t 202401010000 "$WORK/mac/dag-2024-01-01.dump" "$WORK/mac/eigen.txt"
rm "$WORK/backups"/week-*
tar -C "$WORK/backups" -cf "$WORK/minder.tar" .
mac <"$WORK/minder.tar" >/dev/null || fail "uitpakken"
[[ "$(ls -A "$WORK/mac")" == "$(printf '%s\neigen.txt' "$files" | sort)" ]] || fail "verkeerd opgeruimd op de Mac: $(ls -A "$WORK/mac")"
mkdir "$WORK/bin" "$WORK/oud"
printf '#!/bin/sh\ncat "%s/oud.tar"\n' "$WORK" >"$WORK/bin/ssh"
printf '#!/bin/sh\ntouch "%s/melding"\n' "$WORK" >"$WORK/bin/osascript"
chmod +x "$WORK/bin"/*
fetch() { rm -f "$WORK/melding"; PATH="$WORK/bin:$PATH" SERVER=a@b MAP="$WORK/mac2" bash deploy/mac/backup-ophalen.sh ophalen >/dev/null; }
echo oud >"$WORK/oud/dag-2026-01-01.dump"; touch -t 202601010000 "$WORK/oud/dag-2026-01-01.dump"
tar -C "$WORK/oud" -cf "$WORK/oud.tar" .; fetch
[[ -e "$WORK/melding" ]] || fail "geen melding als de server geen nieuwe back-ups meer maakt"
echo nieuw >"$WORK/oud/dag-2026-12-29.dump"; tar -C "$WORK/oud" -cf "$WORK/oud.tar" .; fetch
[[ ! -e "$WORK/melding" ]] || fail "een melding terwijl alles goed gaat"
ok "alleen hele overdrachten; oude back-ups gaan na 400 dagen weg"

echo "Back-up OK"
