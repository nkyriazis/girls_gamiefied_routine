#!/bin/bash
# After deploy-rpi.sh: does piserve run the release, with the family's data as it was?
# Usage: tools/deploy/verify.sh <commit> <backup folder taken before the deploy>
set -Eeuo pipefail
. "$(dirname "$0")/common.sh"
[ $# = 2 ] || { echo "usage: verify.sh <commit> <backup folder>"; exit 2; }
SHA=$(git rev-parse "$1"); SRC=$2; bad=0
trap 'echo "verify: LOOK NOW (stopped at line $LINENO; rollback: see the classify output)"' ERR
sleep 5
head=$(pi 'git rev-parse HEAD'); back=$(pi_build); front=$(pi "curl -sf localhost:$PI_PORT/build.json" | jq -r .build)
echo "verify: checkout ${head:0:7}, backend ${back:0:7}, frontend ${front:0:7}"
for b in "$head" "$back" "$front"; do [ "$b" = "$SHA" ] || bad=1; done
[ $bad = 0 ] || echo "   ⛔ not all at ${SHA:0:7}"

stars=$(pi "curl -sf localhost:$PI_PORT/api/admin/state" | jq -cS .userStars)
was=$(docker run --rm -v "$SRC:/b:ro" --entrypoint node "$IMAGE:sha-${SHA:0:7}" -e \
  "const {DatabaseSync}=require('node:sqlite');const r=new DatabaseSync('/b/routine.db',{readOnly:true}).prepare('SELECT userId, stars FROM user_stars').all();console.log(JSON.stringify(Object.fromEntries(r.map(x=>[x.userId,x.stars]))))" | jq -cS .)
echo "   stars: $stars (at the backup: $was)"
[ "$stars" = "$was" ] || echo "   ⚠ stars differ from the backup: fine if the kids earned or spent since, look if not"

v=$(pi "curl -sf localhost:$PI_PORT/api/admin/validation-status")
jq -e 'has("config") and has("warnings")' <<<"$v" >/dev/null || { echo "   ⛔ validation-status changed shape: $v"; bad=1; }
echo "   config: $(jq -c '{config, warnings:(.warnings|length)}' <<<"$v")"
[ "$(jq -c .config <<<"$v")" = null ] || bad=1

# What the screens get: one STATE from the running backend, with the release's build
s=$(pi "docker exec $BACKEND node -e 'const ws=new WebSocket(\"ws://localhost:3000/ws\");setTimeout(()=>process.exit(1),20000);ws.onmessage=(m)=>{const x=JSON.parse(m.data);if(x.type!==\"STATE\")return;console.log(JSON.stringify({build:x.payload.build,users:x.payload.users.length,lessons:(x.payload.lessons||[]).length}));process.exit(0)}'") \
  || { echo "   ⛔ no STATE from the backend"; s='{}'; bad=1; }
echo "   screens: $s"
[ "$(jq -r .build <<<"$s")" = "$SHA" ] || bad=1

probs=$(pi "docker logs $BACKEND 2>&1" | grep -iE 'error|fail|invalid|"level":(40|50|60)' || true)
[ -z "$probs" ] || { echo "   ⛔ backend log:"; echo "$probs" | head -15 | sed 's/^/     /'; bad=1; }
pi "docker logs $BACKEND 2>&1" | grep -oE '\[ACTION:(CONFIG_MIGRATED|LESSON_MIGRATED)\].*' | sed 's/^/   /' || true
echo "   deploy backup: $(pi 'ls -d backups/2* | tail -1')"
trap - ERR
if [ $bad = 0 ]; then echo "verify: OK"; else echo "verify: LOOK NOW (rollback: see the classify output)"; exit 1; fi
