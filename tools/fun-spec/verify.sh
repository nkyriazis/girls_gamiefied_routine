#!/bin/sh
# Apalache through `quint verify`, in the container: for a kind, the inductive proof of `inv` (when kinds.json says it comes
# cheaply), `inv` bounded to DEPTH steps, and each witness (a counterexample within DEPTH steps shows the state reachable).
# Every run has 30 minutes; the line says what finished.
set -u
kind="$1"
cd "$(dirname "$0")"
WORK="$(mktemp -d)"; cp spec/*.qnt "$WORK"; cd "$WORK" || exit 1
cfg() { node -e 'const k=require("/repo/tools/fun-spec/kinds.json")["'"$kind"'"];const v=k["'"$1"'"];console.log(Array.isArray(v)?v.join(" "):v??"")'; }
DEPTH="${DEPTH:-$(cfg depth)}"; INDUCTIVE="$(cfg inductive)"; WITNESSES="$(cfg apalacheWitnesses)"; [ -n "$WITNESSES" ] || WITNESSES="$(cfg witnesses)"; BOUND="$(cfg bound)"
T=1800
failed=0
run() { s=$(date +%s); timeout $T quint verify "$@" >out.log 2>&1; rc=$?; t=$(( $(date +%s) - s )); }
if [ "$INDUCTIVE" = true ]; then
  run "$kind.qnt" --inductive-invariant inductiveInv
  if [ $rc = 0 ]; then echo "ok    $kind: inv proved for runs of any length (inductive, ${t} s)"
  elif [ $rc = 124 ]; then echo "TIMEOUT $kind: inductive proof not finished in 30 min"
  elif grep -q counterexample out.log; then failed=1; echo "FAIL  $kind: inductive invariant has a counterexample (not inductive, or a bug)"; tail -30 out.log
  else echo "ERROR $kind: inductive run ($rc)"; tail -15 out.log; failed=1; fi
fi
run "$kind.qnt" --invariant inv --max-steps "${BOUND:-$DEPTH}"
if [ $rc = 0 ]; then echo "ok    $kind: inv holds for every run up to ${BOUND:-$DEPTH} steps (bounded, ${t} s)"
elif [ $rc = 124 ]; then echo "TIMEOUT $kind: bounded inv (${BOUND:-$DEPTH} steps) not finished in 30 min"
elif grep -q counterexample out.log; then failed=1; echo "FAIL  $kind: inv violated within ${BOUND:-$DEPTH} steps"; tail -30 out.log; cp -r _apalache-out /out/$kind-apalache 2>/dev/null
else echo "ERROR $kind: bounded run ($rc)"; tail -15 out.log; failed=1; fi
for x in $(cfg extraInv); do
  run "$kind.qnt" --invariant "$x" --max-steps "${BOUND:-$DEPTH}"
  if [ $rc = 0 ]; then echo "ok    $kind: $x holds for every run up to ${BOUND:-$DEPTH} steps (bounded, ${t} s)"
  elif [ $rc = 124 ]; then echo "TIMEOUT $kind: $x (${BOUND:-$DEPTH} steps) not finished in 30 min"
  elif grep -q counterexample out.log; then failed=1; echo "FAIL  $kind: $x violated within ${BOUND:-$DEPTH} steps"; tail -30 out.log
  else echo "ERROR $kind: $x ($rc)"; tail -15 out.log; failed=1; fi
done
for w in $WITNESSES; do
  [ -n "${ONLY:-}" ] && [ "$ONLY" != "$w" ] && continue
  run "$kind.qnt" --invariant "$w" --max-steps "$DEPTH"
  if [ $rc = 0 ]; then failed=1; echo "FAIL  $kind: witness $w never violated within $DEPTH steps (unreachable?)"
  elif [ $rc = 124 ]; then echo "TIMEOUT $kind: witness $w not finished in 30 min"
  elif grep -q counterexample out.log; then echo "ok    $kind: $w is reachable (${t} s)"
  else failed=1; echo "ERROR $kind: witness $w ($rc)"; tail -10 out.log; fi
done
rm -rf "$WORK"
exit $failed
