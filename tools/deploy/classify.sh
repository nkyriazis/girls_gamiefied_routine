#!/bin/bash
# What a release changes that matters to piserve's live data, and what a rollback from it takes.
# Usage: tools/deploy/classify.sh <from commit (what the Pi runs)> <to commit (the release)>
# It reads git only. It names what moved; reading those diffs is still yours (README.md).
set -euo pipefail
FROM=$1; TO=$2
cd "$(git rev-parse --show-toplevel)"

block() { git show "$1:backend/src/store.ts" 2>/dev/null | sed -n '/^const MIGRATIONS/,/^];/p'; }
konst() { git show "$1:$2" 2>/dev/null | grep -oE "$3 *= *[0-9]+" | grep -oE '[0-9]+$' || echo '?'; }
changed() { ! git diff --quiet "$FROM" "$TO" -- "$@"; }

echo "== $(git log --oneline -1 "$FROM") → $(git log --oneline -1 "$TO")"
git log --oneline --first-parent "$FROM..$TO" | sed 's/^/   /'

db=no; data=no; lessons=no; dbkind=
if [ "$(block "$FROM")" != "$(block "$TO")" ]; then
  added=$(diff <(block "$FROM") <(block "$TO") | sed -n 's/^> //p' || true)
  # Only adds (tables, indexes, columns)? migrations.py says what doesn't: code, renames, rewrites, triggers...
  other=$(python3 "$(dirname "$0")/migrations.py" <<<"$added")
  if [ -z "$other" ]; then db=additive; dbkind="only adds (tables, indexes, columns)"
  else db=yes; dbkind="not only adds: $(head -2 <<<"$other" | cut -c1-80 | paste -sd'|' | sed 's/|/ | /')"; fi
fi
DF=$(konst "$FROM" shared/types.ts DATA_SCHEMA_VERSION); DT=$(konst "$TO" shared/types.ts DATA_SCHEMA_VERSION)
# Before #146 there was no DATA_SCHEMA_VERSION: a file without schemaVersion is version 1
[ "$DF" = "?" ] && DF=1; [ "$DT" = "?" ] && DT=1
LF=$(konst "$FROM" shared/lessons.ts LESSON_FORMAT); LT=$(konst "$TO" shared/lessons.ts LESSON_FORMAT)
[ "$DF" != "$DT" ] && data=yes
[ "$LF" != "$LT" ] && lessons=yes

echo "== Data"
echo "   database migrations (store.ts MIGRATIONS): $db${dbkind:+ ($dbkind)}"
echo "   data.json format: v$DF → v$DT"
echo "   lesson format: $LF → $LT"
changed backend/src/stateMigrations.ts && echo "   stateMigrations.ts changed (snapshot renames)"
changed backend/*.schema.json && echo "   schemas changed: $(git diff --name-only "$FROM" "$TO" -- 'backend/*.schema.json' | xargs -n1 basename | tr '\n' ' ')"
changed backend/data.json backend/exercises.json && echo "   ⛔ the release touches backend/data.json or exercises.json: deploy-rpi.sh will refuse it"

echo "== Deploy machinery"
for f in deploy-rpi.sh restore-backup.sh docker-compose.yml docker-compose.release.yml secrets.env.age \
         tools/secrets/vault.sh frontend/nginx.conf frontend/Dockerfile backend/Dockerfile .dockerignore; do
  changed "$f" && echo "   changed: $f"
done
changed deploy-rpi.sh && echo "   ⚠ deploy-rpi.sh changed: the Pi runs its OLD copy this time (git replaces the file under the running bash), so anything the new one adds (e.g. to its backup) starts with the next deploy"
true

echo "== Rollback from this release (backend stopped)"
echo "   images: docker tag …:previous …:latest for backend and frontend, then up -d"
[ $db = yes ] && echo "   + routine.db from the deploy's backups/<stamp>/ (the older image can't read the renamed or rewritten tables; stars since the deploy are lost)"
[ $db = additive ] && echo "   (the database keeps the new tables; the older image ignores them, so no restore)"
[ $data = yes ] && echo "   + backend/data.json.pre-v$DT-<stamp> back over data.json (the older image refuses v$DT)"
if [ $lessons = yes ]; then
  if changed deploy-rpi.sh && ! git show "$FROM:deploy-rpi.sh" | grep -q 'backend/lessons'; then
    echo "   + backend/lessons/ from the off-Pi backup (backup-live.sh): this deploy runs the old deploy-rpi.sh, whose backup has no lessons/; or each folder's lesson.json.pre-v$LT back over lesson.json"
  else echo "   + backend/lessons/ from the deploy's backup (folders were written forward to format $LT)"; fi
fi
[ $db != yes ] && [ $data = no ] && [ $lessons = no ] && echo "   nothing else: images only"
true
