#!/bin/bash
# Copy piserve's live data to this machine while the site runs: the database as one consistent file
# (VACUUM INTO inside the running backend, the copy integrity_checked), data.json, exercises.json, lessons/ and
# uploads/, with SHA256SUMS. Read-only on the Pi apart from a temp copy it removes. Prints the folder it wrote, last.
# Usage: tools/deploy/backup-live.sh <label, e.g. pre-158>
set -euo pipefail
. "$(dirname "$0")/common.sh"
[ $# = 1 ] || { echo "usage: backup-live.sh <label>"; exit 2; }
umask 077                                              # the family's data: readable by the owner only
D="$BACKUPS/$1-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$D"
# The temp copy on the Pi (and in the container) is the family's data too: removed whatever happens
cleanup() { ssh "$PI" "rm -f /tmp/ggr-snap.db; docker exec $BACKEND rm -f /tmp/snap.db" < /dev/null >/dev/null 2>&1 || true; }
trap cleanup EXIT
ssh "$PI" "docker exec $BACKEND node -e \"const {DatabaseSync}=require('node:sqlite');new DatabaseSync(process.env.DB_FILE).exec(\\\"VACUUM INTO '/tmp/snap.db'\\\");const c=new DatabaseSync('/tmp/snap.db',{readOnly:true}).prepare('PRAGMA integrity_check').get().integrity_check;if(c!=='ok'){console.error(c);process.exit(2)}\" \
  && docker cp $BACKEND:/tmp/snap.db /tmp/ggr-snap.db" < /dev/null
scp -q "$PI:/tmp/ggr-snap.db" "$D/routine.db"
scp -q "$PI:$PI_DIR/backend/data.json" "$PI:$PI_DIR/backend/exercises.json" "$D/"
for dir in lessons uploads; do
  if ssh "$PI" "test -d $PI_DIR/backend/$dir" < /dev/null; then rsync -a "$PI:$PI_DIR/backend/$dir" "$D/"; fi
done
(cd "$D" && find . -type f ! -name SHA256SUMS -exec sha256sum {} + | sed 's|  \./|  |' | sort -k 2 > SHA256SUMS)
echo "backup: $(du -sh "$D" | cut -f1), $(wc -l < "$D/SHA256SUMS") files"
echo "$D"
