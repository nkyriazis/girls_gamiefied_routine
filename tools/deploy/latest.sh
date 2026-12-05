#!/bin/bash
# Just before deploy-rpi.sh: is what the Pi will get the release that was rehearsed? deploy-rpi.sh fast-forwards
# to origin/master and pulls :latest, so both must be the release: master's head, and :latest the same image
# (by digest) as :sha-<release>, backend and frontend. A build started since the rehearsal moves :latest.
# Usage: tools/deploy/latest.sh <release commit>
set -euo pipefail
. "$(dirname "$0")/common.sh"
[ $# = 1 ] || { echo "usage: latest.sh <release commit>"; exit 2; }
git fetch -q origin
SHA=$(git rev-parse "$1"); bad=0
[ "$SHA" = "$(git rev-parse origin/master)" ] || { echo "⛔ ${SHA:0:7} is not origin/master ($(git rev-parse --short origin/master)): deploy-rpi.sh would deploy that"; bad=1; }
digest() { docker buildx imagetools inspect "$1" --format '{{json .Manifest}}' | jq -r .digest; }
for img in routine-backend routine-frontend; do
  l=$(digest "ghcr.io/nkyriazis/$img:latest"); s=$(digest "ghcr.io/nkyriazis/$img:sha-${SHA:0:7}")
  if [ "$l" = "$s" ]; then echo "latest: $img:latest is sha-${SHA:0:7}"
  else echo "⛔ $img:latest ($l) is not sha-${SHA:0:7} ($s)"; bad=1; fi
done
exit $bad
