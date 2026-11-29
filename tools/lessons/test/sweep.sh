#!/usr/bin/env bash
# Every built lesson under tools/lessons/work through check.mjs: what each check that doesn't pass says, per lesson.
# A new check is tried here before anyone relies on it: it must find the mistake it was made for and nothing else.
#   tools/lessons/test/sweep.sh [<pattern of check names>]      e.g. sweep.sh 'true-false|wrong option'
# Prints «<lesson>  FAIL|LOOK|PEND  <check>  (detail)», then a count per check. Exits 0.
set -uo pipefail
cd "$(dirname "$0")/../../.."
pat=${1:-.}
out=$(for d in tools/lessons/work/*/; do
  id=$(basename "$d")
  [ -f "$d/package/lesson.json" ] && [ -f "$d/lesson.src.json" ] || continue
  tools/lessons/test/test.sh "$id" 2>/dev/null | grep -E '^(FAIL|LOOK|PEND)  ' | grep -E -- "$pat" | sed "s/^/$id  /"
done)
echo "$out"
echo "== per check"
echo "$out" | sed -E 's/^\S+  (FAIL|LOOK|PEND)  //; s/  \(.*//' | grep -v '^$' | sort | uniq -c | sort -rn
