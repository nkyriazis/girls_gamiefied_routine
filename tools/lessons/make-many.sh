#!/usr/bin/env bash
# Several lessons at once: make.sh for each line, side by side, then their voices in the one GPU queue and the zips.
# Each line is one make.sh call as it would be typed: VAR=value settings first (ASKED, NOTES, MODEL), then make.sh's
# arguments, shell-quoted; # starts a comment.
#   ASKED="Ιστορία σελίδες 41–43" istoria-g-41-43 10-0056-02_V3_Istoria_G-Dimotikou_Vivlio-Mathiti.pdf 42 44 41 "Κεφάλαιο 9"
#   tools/lessons/make-many.sh <file of lines>      (- reads them from stdin)
# JOBS=n runs at most n at once (default: all; JOBS=1 is one after another, for when the owner says limits are near).
# Runs share nothing but the GPU queue (voice.sh's lock) and the rounds log (appended a line at a time): each has its
# own work/<id>/ and tools/harness/runs/<id>-<stamp>/ (its own settings, state and lock), so one id per file.
# Each make.sh records its lesson's voice ahead once the review passes; when all have ended, voices.sh builds the ones
# that ended done, or stuck at exam_review (a bank the reader still had findings on: packed anyway, the findings go to
# the owner), recording only what is missing. Prints, per lesson, make.sh's last two lines, then voices.sh's line, then
# the open exam findings of those stuck at exam_review. Logs: work/<id>/.make.log, work/<id>/.voice.log.
# Exit: 0 when every lesson was made and voiced (signed or waits for the owner's ear), else 1.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../.."
[ $# -eq 1 ] || { sed -n 2,15p "$0"; exit 2; }
work=tools/lessons/work
# One line per lesson as NUL-separated words: the settings (NAME=value), then make.sh's arguments
list=$(python3 -c 'import re, shlex, sys
seen = set()
for n, line in enumerate(open(sys.argv[1] if sys.argv[1] != "-" else 0, encoding="utf-8"), 1):
    w = shlex.split(line, comments=True)
    if not w:
        continue
    k = 0
    while k < len(w) and re.match(r"[A-Z_][A-Z0-9_]*=", w[k]):
        k += 1
    env, args = w[:k], w[k:]
    if len(args) < 5:
        sys.exit("line %d: settings first, then <id> <pdf> <from> <to> <firstPrinted> [chapter]" % n)
    if args[0] in seen:
        sys.exit("line %d: %s twice (one run per lesson)" % (n, args[0]))
    seen.add(args[0])
    print("\x1f".join(env + ["--"] + args))' "$1") || exit 2
mapfile -t calls <<< "$list"
[ -n "$list" ] || { echo "no lessons in $1" >&2; exit 2; }
jobs=${JOBS:-${#calls[@]}}

declare -A made=() id_of=(); ids=()
# One run ended: its exit code, and make.sh's last lines
reap() {
  local pid= code
  wait -n -p pid "${!id_of[@]}"; code=$?
  [ -n "$pid" ] || return 0
  local id=${id_of[$pid]}; unset "id_of[$pid]"; made[$id]=$code
  echo "== $id"; grep -E '^(HARNESS|total:)' "$work/$id/.make.log" | sed 's/^/   /'
}
for call in "${calls[@]}"; do
  IFS=$'\x1f' read -r -a w <<< "$call"
  env=(); while [ "${w[0]}" != -- ]; do env+=("${w[0]}"); w=("${w[@]:1}"); done; w=("${w[@]:1}")
  id=${w[0]}; ids+=("$id"); mkdir -p "$work/$id"
  while [ ${#id_of[@]} -ge "$jobs" ]; do reap; done
  env "${env[@]}" tools/lessons/make.sh "${w[@]}" > "$work/$id/.make.log" 2>&1 &
  id_of[$!]=$id; echo "make   $id"
done
while [ ${#id_of[@]} -gt 0 ]; do reap; done

# Packed: done, or stuck at exam_review (the lesson and its bank build; the reader's last findings stay open)
pack=(); stuck=(); bad=0
for id in "${ids[@]}"; do
  line=$(grep '^HARNESS' "$work/$id/.make.log" | tail -1)
  if [ "${made[$id]}" = 0 ]; then pack+=("$id")
  elif [ "${made[$id]}" = 2 ] && [[ $line == *"state=exam_review"* ]]; then pack+=("$id"); stuck+=("$id")
  else bad=1; echo "not packed: $id (${line:-make.sh failed: $work/$id/.make.log})"; fi
done
if [ ${#pack[@]} -gt 0 ]; then
  echo "== the voices and the zips"
  out=$(tools/lessons/voices.sh "${pack[@]}") || bad=1
  printf '%s\n' "$out" | grep -vE '^(start|again) ' || true
fi
for id in "${stuck[@]}"; do
  v=$(grep '^HARNESS' "$work/$id/.make.log" | tail -1 | sed 's/.* run=//')/work/exam-verdict.json
  echo "== $id: stuck at exam_review, packed; the reader's open findings ($v):"
  python3 -c 'import json, sys
for f in json.load(open(sys.argv[1])).get("blocking", []):
    print("   - " + (f if isinstance(f, str) else json.dumps(f, ensure_ascii=False)))' "$v" 2>/dev/null || echo "   (no verdict file)"
done
exit $bad
