#!/usr/bin/env bash
# Before a lesson run spends anything: is everything its later steps need here? A missing thing found at minute 0 costs
# a line; found at the video, an hour. FAIL stops the run (exit 1); WARN goes with it (the step will wait or ask).
#   tools/lessons/preflight.sh [<id>]
# Each FAIL and WARN goes into the rounds log (step "fail"/"warn", with its category), so the kinds that recur show.
set -uo pipefail
cd "$(dirname "$0")/../.."
id=${1:--}; bad=0
say() { echo "$1 $2: $3"; [ "$1" = ok ] || tools/lessons/speech/log.sh "$(echo "$1" | tr A-Z a-z)" "$id" 0 "{\"cat\":\"$2\"}"; }

[ -d materials/pdf ] && say ok books "materials/pdf" || { say FAIL books "no materials/pdf: tools/edu-materials/mirror.sh"; bad=1; }
avail=$(df -Pm . | awk 'NR==2 {print $4}')
[ "$avail" -ge 5000 ] && say ok disk "$((avail / 1024)) GB free" || { say FAIL disk "$avail MB free, 5 GB needed (the takes, the video)"; bad=1; }
for img in help-voice:tools/help-voice routine-evidence:tools/evidence edu-materials-tools:tools/edu-materials lesson-figures:tools/lessons/figures; do
  # There, not rebuilt: a rebuild here cost 6 minutes once (a big build context); the scripts build their own
  docker image inspect "${img%%:*}" >/dev/null 2>&1 && say ok image "${img%%:*}" ||
    { docker build -q -t "${img%%:*}" "${img#*:}" >/dev/null 2>&1 && say ok image "${img%%:*} (built)" || { say FAIL image "${img%%:*} does not build"; bad=1; }; }
done
if sched=$(curl -sf --max-time 5 localhost:5173/api/debug/schedule); then
  say ok stack "the dev stack answers"
  soon=$(echo "$sched" | python3 -c '
import json, sys, datetime as d
now = d.datetime.now(d.timezone.utc)
for x in json.load(sys.stdin)["schedules"]:
    t = d.datetime.fromisoformat(x["nextRun"].replace("Z", "+00:00"))
    if (t - now).total_seconds() < 75 * 60: print(x["id"], "at", x["nextRunLocal"])' | paste -sd, -)
  [ -z "$soon" ] && say ok schedule "nothing fires in the next 75 minutes" ||
    say WARN schedule "$soon fires within 75 minutes: the video waits until it is past"
else
  say FAIL stack "the dev stack is down (the video needs it): docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d"; bad=1
fi
if free=$(nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits 2>/dev/null | head -1); then
  [ "$free" -ge "${VOICE_MIB:-7500}" ] && say ok gpu "$free MiB free, room for $((free / ${VOICE_MIB:-7500})) voice jobs" ||
    say WARN gpu "$free MiB free: the voice waits for room (another project holds the GPU)"
else
  say FAIL gpu "no GPU (nvidia-smi)"; bad=1
fi
exit $bad
