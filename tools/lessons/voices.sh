#!/usr/bin/env bash
# The owl's voice for several lessons: tools/lessons/build.sh for each (record what is new, listen, the gate, the
# zip). The builds start together; their recordings take turns in the one GPU queue (voice.sh's lock), so two never
# compete for the GPU, and a lesson whose voice make.sh already recorded ahead records only what is missing. Inside a
# recording, voice.sh sizes its workers by the GPU's free memory (it is shared with other projects). A build that dies
# of «CUDA out of memory» (voice.sh found no room for VOICE_PATIENCE) is queued again, 3 times: that is the GPU's
# state, not the lesson's fault; then it is reported as "nogpu".
#   tools/lessons/voices.sh <id>…
# Prints one line per lesson: canary (the first clips all failed: the voice or the GPU; stopped early) | signed (every
# word the gate asks about heard by the owner; the zip is made) | waits (words wait for the owner's ear:
# tools/lessons/signoff.sh page) | failed (with the end of its log) | nogpu; and "listen <id>: …" for each clip under
# the bar (CHECK). Each lesson's whole log: tools/lessons/work/<id>/.voice.log. Exits 1 on a canary, failed or nogpu.
set -uo pipefail
cd "$(dirname "$0")/../.."
[ $# -ge 1 ] || { sed -n 2,12p "$0"; exit 2; }
work=tools/lessons/work
# (for trying this script without a GPU: VOICE_BUILD and VOICE_LOGS stand in for the build and work/)
build=${VOICE_BUILD:-tools/lessons/build.sh}; logs=${VOICE_LOGS:-$work}
for id in "$@"; do [ -f "$work/$id/lesson.src.json" ] || { echo "No $work/$id/lesson.src.json" >&2; exit 2; }; done

declare -A lesson tries; bad=0
begin() { mkdir -p "$logs/$1"; $build "$1" > "$logs/$1/.voice.log" 2>&1 & lesson[$!]=$1; echo "start  $1"; }
for id in "$@"; do begin "$id"; done
while [ ${#lesson[@]} -gt 0 ]; do
  pid=; wait -n -p pid "${!lesson[@]}"; code=$?
  [ -n "$pid" ] || continue
  id=${lesson[$pid]}; unset "lesson[$pid]"; log=$logs/$id/.voice.log
  if [ $code -ne 0 ] && grep -qi 'out of memory' "$log"; then
    tries[$id]=$(( ${tries[$id]:-0} + 1 ))
    if [ "${tries[$id]}" -le 3 ]; then echo "again  $id (no room on the GPU; try ${tries[$id]} of 3)"; begin "$id"; continue; fi
    echo "nogpu  $id (no room on the GPU 4 times)"; bad=1; continue
  fi
  grep -E '\bCHECK\b' "$log" | sed "s/^/listen $id: /" || true
  if [ $code -eq 0 ]; then echo "signed $id"
  elif grep -q "The owl's words wait for the owner" "$log"; then echo "waits  $id"
  elif grep -q '^\[[0-9]*\] CANARY' "$log"; then echo "canary $id"; grep -m1 'CANARY' "$log" | sed 's/^/    /'; bad=1
  else echo "failed $id"; tail -15 "$log" | sed 's/^/    /'; bad=1; fi
done
exit $bad
