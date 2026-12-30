#!/bin/bash
# Fetches the backups from the server to this Mac.
# Once:      bash deploy/mac/backup-ophalen.sh installeren <gebruiker>@<server> [map]
# After that macOS runs it every day.
set -euo pipefail

NAME=nl.waterpeijl.backup
HOME_DIR="$HOME/Library/Application Support/WaterPeijl"
PLIST="$HOME/Library/LaunchAgents/$NAME.plist"
KEY="$HOME/.ssh/waterpeijl-backup"
SERVER="${SERVER:-}"
MAP="${MAP:-$HOME/WaterPeijl-backups}"

# Only a transfer that arrived completely adds files.
unpack() {
  mkdir -p "$MAP"
  local temp file
  temp="$(mktemp -d)"
  if ! tar -C "$temp" -xf -; then
    rm -rf "$temp"
    echo "De overdracht is niet compleet; er is niets veranderd." >&2
    return 1
  fi
  for file in "$temp"/*.dump; do
    [[ -s "$file" && ! -e "$MAP/$(basename "$file")" ]] || continue
    # The folder may be on another disk, where moving is not done at once.
    if ! { cp -p "$file" "$MAP/.nieuw" && mv "$MAP/.nieuw" "$MAP/$(basename "$file")"; }; then
      rm -rf "$temp"
      return 1
    fi
  done
  rm -rf "$temp"
  find "$MAP" -maxdepth 1 \( -name 'dag-*.dump' -o -name 'week-*.dump' -o -name 'maand-*.dump' -o -name 'hand-*.dump' \) -mtime +400 -delete
}

fetch() {
  ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 "$SERVER" backup </dev/null | unpack
}

# Also after fetching: the server itself may have stopped making new ones.
warn() {
  [[ -z "$(find "$MAP" -maxdepth 1 -name '*.dump' -mtime -3 2>/dev/null)" ]] || return 0
  echo "$(date '+%d-%m-%Y %H:%M') de laatste back-up is ouder dan 3 dagen" >&2
  osascript -e 'display notification "De laatste back-up is ouder dan 3 dagen. Kijk of de server en de container backup goed werken." with title "WaterPeijl"' || true
}

run() {
  local tries
  for tries in 1 2 3; do
    if fetch; then
      echo "$(date '+%d-%m-%Y %H:%M') opgehaald: $(ls "$MAP" | grep -c '\.dump$') back-ups in $MAP"
      warn
      return
    fi
    # Just after waking up the network may not be there yet.
    [[ $tries == 3 ]] || sleep 30
  done
  echo "$(date '+%d-%m-%Y %H:%M') ophalen is mislukt" >&2
  warn
  return 1
}

xml() { sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' <<<"$1"; }

install() {
  [[ "$SERVER" == *@* ]] || { echo "Gebruik: bash deploy/mac/backup-ophalen.sh installeren <gebruiker>@<server> [map]" >&2; exit 2; }
  mkdir -p "$HOME_DIR" "$HOME/Library/LaunchAgents" "$HOME/.ssh" "$MAP"
  chmod 700 "$HOME/.ssh"
  [[ -f "$KEY" ]] || ssh-keygen -q -t ed25519 -N '' -C waterpeijl-backup -f "$KEY"
  if ! ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new "$SERVER" backup </dev/null 2>/dev/null | tar -tf - >/dev/null 2>&1; then
    echo "De server geeft nog geen back-ups aan deze Mac."
    echo "Voer dit één keer uit op de server en daarna deze opdracht opnieuw:"
    echo
    echo "mkdir -p -m 700 ~/.ssh && echo 'restrict,command=\"tar -C /home/${SERVER%@*}/boodschappen/backups --exclude=.tmp* -cf - .\" $(cat "$KEY.pub")' >> ~/.ssh/authorized_keys"
    echo
    exit 1
  fi
  cp "$0" "$HOME_DIR/backup-ophalen.sh"
  cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$NAME</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>$(xml "$HOME_DIR/backup-ophalen.sh")</string><string>ophalen</string>
  </array>
  <key>EnvironmentVariables</key><dict>
    <key>SERVER</key><string>$(xml "$SERVER")</string>
    <key>MAP</key><string>$(xml "$MAP")</string>
  </dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$(xml "$HOME_DIR/logboek.txt")</string>
  <key>StandardErrorPath</key><string>$(xml "$HOME_DIR/logboek.txt")</string>
</dict></plist>
EOF
  plutil -lint -s "$PLIST"
  launchctl bootout "gui/$UID/$NAME" 2>/dev/null || true
  launchctl bootstrap "gui/$UID" "$PLIST"
  echo "Klaar. Elke dag om 12:00 haalt deze Mac de back-ups op naar: $MAP"
  echo "Kijken of het lukt: cat \"$HOME_DIR/logboek.txt\""
}

case "${1:-}" in
  installeren) SERVER="${2:-}"; MAP="${3:-$MAP}"; install ;;
  ophalen) run ;;
  uitpakken) unpack ;;
  *) echo "Gebruik: bash deploy/mac/backup-ophalen.sh installeren <gebruiker>@<server> [map]" >&2; exit 2 ;;
esac
