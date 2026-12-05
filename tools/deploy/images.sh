#!/bin/bash
# Make sure the release's images exist on ghcr: start the image build (docker-build.yml) when the newest
# successful one isn't for <commit>, and wait for it. Exits 1 if the build fails (nothing is pushed then).
# Usage: tools/deploy/images.sh <commit>
set -euo pipefail
. "$(dirname "$0")/common.sh"
git fetch -q origin
SHA=$(git rev-parse "$1")
# deploy-rpi.sh deploys master's head and :latest, never another commit: rehearse and build only that
[ "$SHA" = "$(git rev-parse origin/master)" ] || { echo "⛔ ${SHA:0:7} is not origin/master: deploy-rpi.sh deploys master's head only"; exit 1; }

built=$(gh run list -R $REPO --workflow docker-build.yml --status success -L 20 --json headSha -q '.[].headSha' | grep -x "$SHA" || true)
if [ -n "$built" ]; then echo "images: already built for ${SHA:0:7}"; exit 0; fi

run=$(gh run list -R $REPO --workflow docker-build.yml -L 5 --json databaseId,headSha,status \
  -q ".[] | select(.headSha==\"$SHA\" and .status!=\"completed\") | .databaseId" | head -1)
if [ -z "$run" ]; then
  gh workflow run -R $REPO docker-build.yml --ref master
  for i in $(seq 20); do
    sleep 3
    run=$(gh run list -R $REPO --workflow docker-build.yml -L 3 --json databaseId,headSha -q ".[] | select(.headSha==\"$SHA\") | .databaseId" | head -1)
    [ -n "$run" ] && break
  done
  [ -n "$run" ] || { echo "⛔ the build didn't show up"; exit 1; }
  echo "images: started build $run for ${SHA:0:7}"
else
  echo "images: build $run for ${SHA:0:7} is already running"
fi
gh run watch -R $REPO "$run" --exit-status --interval 30 >/dev/null 2>&1 || true
concl=$(gh run view -R $REPO "$run" --json conclusion -q .conclusion)
gh run view -R $REPO "$run" --json jobs -q '.jobs[] | select(.conclusion!="success" and .conclusion!="skipped") | "   \(.name): \(.conclusion)"'
[ "$concl" = success ] || { echo "⛔ build $run: $concl"; exit 1; }
echo "images: build $run succeeded"
