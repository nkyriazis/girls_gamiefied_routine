#!/usr/bin/env bash
# The owl reads a lesson aloud: records every sentence, title, hard word, question and prompt of a prepared package
# in the owl's voice (tools/help-voice: VoxCPM2 speaks, Whisper listens to every take) into <package>/audio/, and
# fills lesson.json's `audio`. Lines already recorded are kept. Needs the NVIDIA GPU. Then pack again.
#   tools/lessons/voice.sh tools/lessons/work/istoria-e-14/package [--warm]
# The GPU is shared with other projects whose memory grows and shrinks (a training run, ComfyUI), so the number of
# workers moves too: the clips are a queue (read_aloud.py), and a worker is added whenever VOICE_MIB (7500; one grows
# to ~6.7 GB while it speaks) is free, VOICE_GAP seconds (40) after the last one started, so it has taken its memory
# before the next is measured, up to a cap that learns: it starts at VOICE_JOBS (4), drops to the workers still
# alive when one runs out of memory, and rises by one after every 8 clips recorded since. A worker that runs out
# loses only the clip it was on, which goes back in the queue. With none running and no room for VOICE_PATIENCE
# seconds (900): "CUDA out of memory", exit 1 (voices.sh queues the lesson again). A failed run keeps what it recorded
# and heard (merged as --warm), so the next records only the rest. Fails early: a worker's first 3 clips all below the bar is a canary
# (exit 3, every worker stopped); a worker that dies of anything else stops them all (exit 1).
# --warm: record ahead while the text may still change (while a reviewer may still change the text):
# the clips and what was heard are kept, lesson.json is not touched, and the final voice records only what changed.
# One GPU queue across lessons: a run takes the lock VOICE_LOCK (tools/lessons/work/.gpu.lock) before it writes anything
# and holds it to the end, so two lessons' recordings never compete for the GPU (make.sh's warm voice, build.sh's
# final one, voices.sh, lessons made side by side); the next waits, saying so. flock is no strict queue: who waits
# longest is not always next.
set -uo pipefail
cd "$(dirname "$0")/../.."
[ $# -ge 1 ] || { sed -n 2,20p "$0"; exit 2; }
pkg=$1; warm=${2:-}; dir=$pkg/..
need=${VOICE_MIB:-7500}; most=${VOICE_JOBS:-4}; gap=${VOICE_GAP:-40}; patience=${VOICE_PATIENCE:-900}
free() { ${VOICE_FREE:-nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits} | head -1; }
lock=${VOICE_LOCK:-tools/lessons/work/.gpu.lock}; mkdir -p "$(dirname "$lock")"
exec 9>"$lock"
if ! flock -n 9; then
  echo "waiting for the GPU queue: another lesson's voice is recording"; w0=$(date +%s); flock 9
  echo "the GPU is ours after $(( $(date +%s) - w0 )) s"
fi
t0=$(date +%s)
docker build -q -t help-voice tools/help-voice >/dev/null || exit 1
docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/w -w /w node:24-alpine node tools/lessons/lines.mjs "$pkg" > "$dir/lines.json" || exit 1
echo "$(python3 -c "import json,sys; print(len(json.load(open(sys.argv[1]))))" "$dir/lines.json") lines to say"
id=$(basename "$(dirname "$(realpath "$pkg")")")
rm -rf "$dir"/voice-part-*.json "$dir"/.voice-worker-*.log "$dir/.claims" "$dir/.voice-total"

declare -A pid shown; next=0; started=0; most_at_once=0; last_start=-999; last_oom=-999; idle=0; code=0
cap=$most; ooms=0; done_at_oom=0
# Clips recorded so far, by every worker (each saves its part after every clip)
recorded() { python3 -c 'import glob, json, sys
n = 0
for p in glob.glob(sys.argv[1] + "/voice-part-*.json"):
    try: n += len(json.load(open(p))["clips"])
    except Exception: pass  # being replaced this instant
print(n)' "$dir"; }
stop() { for w in "${!pid[@]}"; do docker rm -f "voice-$id-$w" >/dev/null 2>&1; done; }
trap 'stop; exit 130' INT TERM
start() {
  local w=$next; next=$((next + 1)); : > "$dir/.voice-worker-$w.log"
  docker run --rm --name "voice-$id-$w" --gpus all -e PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True \
    -v help-voice-cache:/root/.cache -v "$PWD:/repo" -w /repo/tools/help-voice help-voice \
    sh -c "python -u ../lessons/read_aloud.py /repo/$pkg /repo/$dir/lines.json $w; s=\$?; chown -R $(id -u):$(id -g) /repo/$dir out 2>/dev/null; exit \$s" \
    > "$dir/.voice-worker-$w.log" 2>&1 9>&- &
  pid[$w]=$!; started=$((started + 1)); last_start=$SECONDS
  [ ${#pid[@]} -le $most_at_once ] || most_at_once=${#pid[@]}
  echo "worker $w started ($1; ${#pid[@]} running)"
}
# Clips not yet claimed, or the whole count before any worker has read the lines
left() {
  local total; total=$(cat "$dir/.voice-total" 2>/dev/null) || { echo 999; return; }
  echo $(( total - $(find "$dir/.claims" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l) ))
}
# A dead worker's clip in progress goes back in the queue: its claims with no clip in its part
release() {
  python3 - "$dir" "$1" <<'EOF'
import json, os, shutil, sys
d, w = sys.argv[1], sys.argv[2]
done = set()
p = os.path.join(d, f'voice-part-{w}.json')
if os.path.exists(p):
    done = {os.path.basename(c)[:-4] for c in json.load(open(p))['clips']}
root = os.path.join(d, '.claims')
for cid in os.listdir(root) if os.path.isdir(root) else []:
    by = os.path.join(root, cid, 'by')
    if (not os.path.exists(by) or open(by).read() == w) and cid not in done:
        shutil.rmtree(os.path.join(root, cid))
EOF
}

start "$(free) MiB free"
while :; do
  for w in "${!pid[@]}"; do
    log=$dir/.voice-worker-$w.log
    have=$(wc -l < "$log"); from=${shown[$w]:-0}
    [ "$have" -gt "$from" ] && { sed -n "$((from + 1)),${have}p" "$log" | grep -v ' kept ' | sed "s/^/[$w] /" || true; }
    shown[$w]=$have
    kill -0 "${pid[$w]}" 2>/dev/null && continue
    wait "${pid[$w]}"; c=$?; unset "pid[$w]"
    [ $c -eq 0 ] && continue
    if grep -q '^CANARY' "$log"; then code=3; echo "worker $w: canary failed; stopping all" >&2; stop; break 2; fi
    if grep -qi 'out of memory' "$log"; then
      release "$w"; last_oom=$SECONDS; ooms=$((ooms + 1)); done_at_oom=$(recorded)
      cap=$(( ${#pid[@]} > 1 ? ${#pid[@]} : 1 ))
      echo "worker $w: out of GPU memory; its clip goes back in the queue; at most $cap at once for now"; continue
    fi
    code=1; echo "worker $w died ($c); stopping all:" >&2; tail -5 "$log" | sed "s/^/[$w] /" >&2; stop; break 2
  done
  n_left=$(left)
  [ ${#pid[@]} -eq 0 ] && [ "$n_left" -eq 0 ] && break
  # The cap comes back up as clips get recorded without running out
  [ $cap -lt $most ] && [ $(( $(recorded) - done_at_oom )) -ge 8 ] && { cap=$((cap + 1)); done_at_oom=$(recorded); echo "8 clips without running out: at most $cap at once"; }
  # Grow while there is room and work for one more
  # (or the last 1-2 clips, with no worker left to claim them: a clip given back after a worker ran out of memory
  # waited here for nothing, then read as "out of memory" after 900 s, 2026-12-12)
  if { [ "$n_left" -gt 2 ] || { [ "$n_left" -gt 0 ] && [ ${#pid[@]} -eq 0 ]; }; } && [ ${#pid[@]} -lt $cap ] && [ $((SECONDS - last_start)) -ge $gap ] && [ $((SECONDS - last_oom)) -ge 60 ]; then
    f=$(free); if [ "$f" -ge "$need" ] || { [ ${#pid[@]} -eq 0 ] && [ "$f" -ge 4000 ]; }; then start "$f MiB free"; idle=0; fi
  fi
  if [ ${#pid[@]} -eq 0 ]; then
    idle=$((idle + 5))
    [ $idle -ge $patience ] && { echo "CUDA out of memory: no room on the GPU for $patience s" >&2; code=1; break; }
  fi
  sleep 5
done
trap - INT TERM
if [ $code -ne 0 ]; then
  # Keep what was recorded and heard: the clips are in audio/, and speech.json keeps what Whisper heard of them
  ls "$dir"/voice-part-*.json >/dev/null 2>&1 && python3 tools/lessons/speech/merge.py "$pkg" --warm >/dev/null
  rm -rf "$dir"/voice-part-*.json "$dir/.claims" "$dir/.voice-total"; exit $code
fi
rm -f "$dir"/.voice-worker-*.log
python3 tools/lessons/speech/merge.py "$pkg" $warm || exit 1
# How long, for the rounds log (tools/lessons/speech/README.md, «Getting faster»)
tools/lessons/speech/log.sh "voice${warm:+-warm}" "$id" $(( $(date +%s) - t0 )) "$(python3 -c '
import json, sys; s = json.load(open(sys.argv[1])); r = json.load(open(sys.argv[2]))
print(json.dumps({"clips": len(s["clips"]), "recorded": len(r), "takes": sum(x["takes"] for x in r), "workers": int(sys.argv[3]),
                  "at_once": int(sys.argv[4]), "oom": int(sys.argv[5]), "odd": sum(len(c["odd"]) for c in s["clips"].values())}))' \
  "$dir/speech.json" "$dir/voice-report.json" "$started" "$most_at_once" "$ooms")"
