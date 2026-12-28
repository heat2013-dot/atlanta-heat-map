#!/usr/bin/env bash
# Log Georgia 511 signs now and then every quarter hour, saving each round to the branch checked out in the log folder.
# Usage: GA511_KEY=... log_511_loop.sh <log folder> <seconds to keep going>
# One failed round is skipped; the run only fails if no round worked.
log=$1; end=$(( $(date +%s) + $2 )); good=0
here=$(cd "$(dirname "$0")" && pwd)
while :; do
  if python3 "$here/log_511.py" "$log"; then
    good=$((good + 1))
    git -C "$log" add -A
    git -C "$log" diff --cached --quiet || git -C "$log" commit --quiet -m "511 log $(date -u +%Y-%m-%dT%H:%MZ)"
    git -C "$log" pull --quiet --rebase && git -C "$log" push --quiet || echo "not pushed yet, will retry next round"
  else
    echo "this round failed"
  fi
  now=$(date +%s); wait=$(( ${STEP:-900} - now % ${STEP:-900} ))
  [ $(( now + wait )) -ge "$end" ] && break
  sleep "$wait"
done
[ "$good" -gt 0 ]
