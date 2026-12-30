#!/usr/bin/env bash
# Runs in the "backup" container. Usage: backup.sh nu | dagelijks | opruimen | blijven
set -euo pipefail
export PGCONNECT_TIMEOUT=10
script="$(realpath "$0")"
cd "${BACKUPS:-/backups}"

# Writes a complete backup to the given name, or fails and leaves nothing behind.
make() {
  local file
  file="$(mktemp .tmp-XXXXXX)"
  # Reading everything back also finds a file that was cut off.
  if pg_dump -Fc --exclude-table-data='spring_session*' -f "$file" && pg_restore -f /dev/null "$file"; then
    chmod 600 "$file"
    chown --reference=. "$file"
    sync "$file"
    mv "$file" "$1"
  else
    rm -f "$file"
    echo "Back-up maken is mislukt" >&2
    return 1
  fi
}

copy() { # from, to
  [[ -e "$2" ]] && return
  cp -p "$1" ".tmp-$2"
  mv ".tmp-$2" "$2"
}

keep() { # kind, number
  find . -maxdepth 1 -name "$1-*.dump" | sort -r | tail -n "+$(($2 + 1))" | xargs -r rm -f --
}

tidy() {
  keep dag 7
  keep week 4
  keep maand 6
  keep hand 5
  find . -maxdepth 1 -name '.tmp-*' -mmin +60 -delete
}

daily() {
  local today
  today="dag-$(date +%F).dump"
  [[ -e "$today" ]] && return
  # The first one is made at once; after that at night.
  [[ -n "$(find . -maxdepth 1 -name 'dag-*.dump')" && "$(date +%H)" < "03" ]] && return
  make "$today"
  copy "$today" "week-$(date +%G-%V).dump"
  copy "$today" "maand-$(date +%Y-%m).dump"
  tidy
  echo "$today"
}

case "${1:-}" in
  nu)
    name="hand-$(date +%F-%H%M%S).dump"
    make "$name"
    tidy
    echo "$name"
    ;;
  dagelijks) daily ;;
  opruimen) tidy ;;
  blijven)
    trap 'exit 0' TERM INT
    while true; do
      # Started again each time, so "git pull" also brings a new version of this script.
      "$script" dagelijks || true
      sleep 600 &
      wait $!
    done
    ;;
  *)
    echo "Gebruik: backup.sh nu" >&2
    exit 2
    ;;
esac
