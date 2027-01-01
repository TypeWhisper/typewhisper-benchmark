#!/usr/bin/env bash
# Runs on the controlling computer: renews the sign of life every four minutes until the stop file
# exists there or the given Unix time is reached. Without it measure.mjs ends after 30 minutes.
#   heartbeat.sh <ssh host> <state folder with backslashes, without spaces> <end as Unix time>
set -u
[[ "$2" == *" "* ]] && { echo "The state folder must not contain spaces: $2" >&2; exit 2; }
while [ "$(date +%s)" -lt "$3" ]; do
  answer="$(ssh -n -o ConnectTimeout=20 -o ServerAliveInterval=10 -o ServerAliveCountMax=3 "$1" "cmd /c \"if exist $2\\stop (echo stop) else (echo x> $2\\heartbeat)\"")"
  [[ "$answer" == stop* ]] && break
  sleep 240
done
