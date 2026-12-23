#!/bin/sh
# Proofs of the fun games' rules (tools/fun-spec/README.md), all in Docker with 10 GB of memory a container.
#   tools/fun-spec/run.sh check  [kind...]   simulator (fixed seed) + traces replayed on shared/fun/<kind>.ts
#   tools/fun-spec/run.sh verify [kind...]   Apalache, bounded (30 min a run, one run at a time)
#   tools/fun-spec/run.sh build              the image
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
IMAGE=fun-spec:1
cmd="${1:-check}"; [ $# -gt 0 ] && shift
KINDS="${*:-$(node -e 'console.log(Object.keys(require("'"$HERE"'/kinds.json")).join(" "))' 2>/dev/null || echo 'pairs boxes maze echo draw words')}"
mkdir -p "$HERE/out"
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker build -t "$IMAGE" "$HERE" >&2 || exit 1
[ "$cmd" = build ] && { docker build -t "$IMAGE" "$HERE"; exit $?; }
# RULES_REF=fun-<kind> style: RULES_FROM=fun- takes each kind's rules from the branch fun-<kind> (while the rules are on their own branches)
if [ -n "${RULES_FROM:-}" ]; then
  mkdir -p "$HERE/out/rules"
  for k in $KINDS; do git -C "$REPO" show "$RULES_FROM$k:shared/fun/$k.ts" > "$HERE/out/rules/$k.ts" || exit 1; done
  RULES_ENV="-e RULES_DIR=/out/rules"
else RULES_ENV=""; fi
# one Apalache run at a time, across every caller (flock on the host)
dock() { docker run --rm --memory 10g --memory-swap 10g -v "$REPO:/repo:ro" -v "$HERE/out:/out" -e OUT=/out -e QUINT_SEED $RULES_ENV -w /repo/tools/fun-spec "$IMAGE" "$@"; }
rc=0
case "$cmd" in
  check) for k in $KINDS; do dock node check.mjs "$k" || rc=1; done ;;
  verify) for k in $KINDS; do flock /tmp/fun-spec-apalache.lock docker run --rm --memory 10g --memory-swap 10g -v "$REPO:/repo:ro" -v "$HERE/out:/out" -e DEPTH -e ONLY -w /repo/tools/fun-spec "$IMAGE" sh verify.sh "$k" || rc=1; done ;;
  *) echo "usage: run.sh check|verify|build [kind...]" >&2; exit 2 ;;
esac
exit $rc
