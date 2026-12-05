#!/bin/bash
# Play the release on a copy of the live data, on this machine: the image the Pi runs first (the baseline),
# then the release's, both the amd64 variant of the same multi-arch tags CI pushed. Compares what the new
# backend serves against the baseline. Exits 1 on anything to look at before deploying.
# Usage: tools/deploy/rehearse.sh <backup folder> <old commit> <new commit>
set -Eeuo pipefail
. "$(dirname "$0")/common.sh"
[ $# = 3 ] || { echo "usage: rehearse.sh <backup folder> <old commit> <new commit>"; exit 2; }
SRC=$1; OLD=$IMAGE:sha-$(git rev-parse --short=7 "$2"); NEW=$IMAGE:sha-$(git rev-parse --short=7 "$3")
[ -f "$SRC/routine.db" ] && [ -f "$SRC/data.json" ] || { echo "⛔ $SRC is no backup-live.sh folder"; exit 2; }
umask 077
R=$(mktemp -d -t ggr-rehearsal-XXXX)
# The backend runs as root and writes files there (data.json migrated, its old text kept beside): remove them as root
rm_work() { docker run --rm -v "$R:/r" alpine sh -c 'rm -rf /r/* /r/.[!.]*' && rmdir "$R"; }
trap 'docker rm -f ggr-rehearse >/dev/null 2>&1 || true' EXIT
trap 'echo "rehearsal: LOOK BEFORE DEPLOYING (stopped at line $LINENO; files in $R)"' ERR
mkdir -p "$R/backend"
cp -a "$SRC"/. "$R/backend/"; rm -f "$R/backend/SHA256SUMS"
mkdir -p "$R/backend/uploads"
docker pull -q --platform linux/amd64 "$OLD" >/dev/null; docker pull -q --platform linux/amd64 "$NEW" >/dev/null

run() {
  docker rm -f ggr-rehearse >/dev/null 2>&1 || true
  docker run -d --name ggr-rehearse -p 127.0.0.1:3999:3000 -e TZ=Europe/Athens \
    -e DATA_FILE=/data/data.json -e EXERCISES_FILE=/data/exercises.json -e DB_FILE=/data/routine.db \
    -e STATE_FILE=/data/state.json -e LOGS_FILE=/data/logs.jsonl -e BACKUP_DIR=/tmp/backups \
    -v "$R/backend:/data" -v "$R/backend/uploads:/app/uploads" \
    --platform linux/amd64 "$1" >/dev/null
  for i in $(seq 40); do curl -sf localhost:3999/api/admin/validation-status >/dev/null && return; sleep 1; done
  echo "⛔ $1 didn't come up:"; docker logs ggr-rehearse 2>&1 | tail -30; false
}
# What the screens get: one STATE over /ws (appState() over the real data), and every lesson it lists loaded
# (the library's lazy load, which writes an older lesson format forward)
screens() {
  docker exec ggr-rehearse node -e '
    const ws = new WebSocket("ws://localhost:3000/ws");
    const t = setTimeout(() => { console.log(JSON.stringify({ error: "no STATE in 20 s" })); process.exit(1) }, 20000);
    ws.onmessage = async (m) => {
      const msg = JSON.parse(m.data); if (msg.type !== "STATE") return;
      clearTimeout(t); const s = msg.payload, bad = [];
      for (const l of s.lessons ?? []) {
        const r = await fetch(`http://localhost:3000/api/lessons/${encodeURIComponent(l.id)}`);
        if (!r.ok) bad.push(`${l.id}: ${r.status}`);
      }
      console.log(JSON.stringify({ users: s.users.length, lessons: (s.lessons ?? []).length,
        lessonsUnreadable: bad, configError: s.configError ?? null }));
      process.exit(bad.length || s.configError ? 1 : 0);
    };
    ws.onerror = (e) => { console.log(JSON.stringify({ error: "ws: " + e.message })); process.exit(1) };' > "$R/$1.screens.json"
}
snap() { curl -sf localhost:3999/api/admin/state > "$R/$1.state.json"
         curl -sf localhost:3999/api/admin/validation-status > "$R/$1.validation.json"
         jq -e 'has("config") and has("warnings")' "$R/$1.validation.json" >/dev/null \
           || { echo "⛔ validation-status changed shape: $(cat "$R/$1.validation.json")"; false; }
         screens "$1" || { echo "⛔ $1: the screens' STATE or a lesson failed: $(cat "$R/$1.screens.json")"; false; }; }

run "$OLD"; snap before; docker stop ggr-rehearse >/dev/null
run "$NEW"; sleep 3; snap after
docker logs ggr-rehearse > "$R/after.log" 2>&1

cd "$R"; bad=0
echo "rehearsal: $OLD → $NEW (work folder $R)"
b=$(jq -cS .userStars before.state.json); a=$(jq -cS .userStars after.state.json)
echo "   stars: $a"; [ "$a" = "$b" ] || { echo "   ⛔ stars moved: before $b"; bad=1; }
counts() { jq -c '[to_entries[]|.value|if type=="array" or type=="object" then length else . end]' "$1"; }
if diff <(jq -S . before.state.json) <(jq -S . after.state.json) >/dev/null; then echo "   snapshot: identical"
else
  # A release that renames collections changes the keys; the clock (schedules, alarms expiring, deeds) can
  # change a record between the two runs too. The counts, in the snapshot's order, should still match.
  echo "   snapshot: differs (renamed collections, or the clock moved a record between the runs):"
  for f in before after; do echo "     $f: $(jq -c 'to_entries|map({(.key):(.value|if type=="array" or type=="object" then length else . end)})|add' $f.state.json)"; done
  [ "$(counts before.state.json)" = "$(counts after.state.json)" ] || { echo "   ⚠ record counts differ"; bad=1; }
fi
echo "   screens: $(cat after.screens.json) (before: $(cat before.screens.json))"
[ "$(jq -c '[.users,.lessons]' before.screens.json)" = "$(jq -c '[.users,.lessons]' after.screens.json)" ] || { echo "   ⚠ kids or lessons on the screens differ"; bad=1; }
echo "   config: $(jq -c '{config, warnings:(.warnings|length)}' after.validation.json)"
[ "$(jq -c .config after.validation.json)" = null ] || bad=1
[ "$(jq '.warnings|length' after.validation.json)" = "$(jq '.warnings|length' before.validation.json)" ] || { echo "   ⚠ warnings changed from $(jq '.warnings|length' before.validation.json)"; bad=1; }
probs=$(grep -iE 'error|fail|invalid|"level":(40|50|60)' after.log || true)
[ -z "$probs" ] || { echo "   ⛔ log:"; echo "$probs" | head -15 | sed 's/^/     /'; bad=1; }
grep -oE '\[ACTION:(CONFIG_MIGRATED|LESSON_MIGRATED)\].*' after.log | sed 's/^/   /' || true
ls backend | grep -E 'pre-v|invalid-' | sed 's/^/   kept beside: /' || true
trap - ERR
# The work folder holds a copy of the family's data: kept to look into when something is off, else removed
if [ $bad = 0 ]; then echo "rehearsal: OK"; cd /; rm_work
else echo "rehearsal: LOOK BEFORE DEPLOYING (files in $R)"; exit 1; fi
