#!/usr/bin/env bash
# Make a lesson in one headless session driven by the stage harness (tools/harness): the writer writes, the build
# checks on every stop, an independent reviewer reads it, the writer fixes. The order and the routing are the recipe
# (tools/lessons/recipes/make.json); the craft is the briefs; the rules are the checks. Prints the harness's status.
#   tools/lessons/make.sh <id> <pdf> <from> <to> <firstPrinted> ["the chapter, in words"]
#   tools/lessons/make.sh istoria-e-17 10-0118-02_Istoria_E-Dimotikou_Vivlio-Mathiti.pdf 54 55 53
# NOTES="<the owner's notes, verbatim>" changes a lesson already made instead of writing it anew.
# ASKED="Ιστορία κεφάλαιο 16" (what the owner asked for: «<Subject> κεφάλαιο N» or «<Subject> σελίδες a–b») is
# written into the source as `asked`, the lesson's first line on every card.
# Exit: 0 done, 2 stuck, 3 blocked (the writer said why), 1 harness error. The run's files: tools/harness/runs/<id>-*/.
set -uo pipefail
cd "$(dirname "$0")/../.."
[ $# -ge 5 ] || { sed -n 2,10p "$0"; exit 2; }
id=$1 pdf=$2 from=$3 to=$4 first=$5 chapter=${6:-}
dir=tools/lessons/work/$id
t0=$(date +%s)
mkdir -p "$dir"
# The pages (and their text, as the checks read it) and the pictures measured from the PDF, at once
tools/lessons/pages.sh "$pdf" "$from" "$to" "$dir" >/dev/null & p1=$!
tools/lessons/figures.sh "$pdf" "$from" "$to" "$dir" >/dev/null & p2=$!
wait $p1 || { echo "pages.sh failed" >&2; exit 1; }
wait $p2 || echo "figures.sh failed: the writer boxes the pictures by eye" >&2
echo "setup: $(( $(date +%s) - t0 )) s"
# The recipe for this lesson: its placeholders filled
run=tools/harness/runs/$id-$(date +%Y%m%d-%H%M%S); mkdir -p "$run"
[ -z "${NOTES:-}" ] || [ -f "$dir/lesson.src.json" ] || { echo "NOTES given but $dir/lesson.src.json is missing" >&2; exit 1; }
python3 - "$run/recipe.json" "$id" "$pdf" "$from" "$to" "$first" "$chapter" "${NOTES:-}" <<'EOF'
import json, sys
out, id_, pdf, frm, to, first, chapter, notes = sys.argv[1:]
s = open('tools/lessons/recipes/make.json').read()
line = f' The chapter: «{chapter}».' if chapter else ''
nline = (f'\nThe lesson\'s source exists already: don\'t write it anew. Apply the owner\'s notes to it, verbatim: «{notes}». '
         'In report.md, also write each note as a correction the owner may promote (what was wrong, the rule it suggests).') if notes else ''
for k, v in {'id': id_, 'pdf': pdf, 'from': frm, 'to': to, 'firstPrinted': first, 'chapterLine': line, 'notesLine': nline}.items():
    s = s.replace('{{' + k + '}}', json.dumps(v)[1:-1])
json.loads(s)
open(out, 'w').write(s)
EOF
python3 tools/harness/harness.py check-recipe "$run/recipe.json" >/dev/null || { python3 tools/harness/harness.py check-recipe "$run/recipe.json"; exit 1; }
python3 tools/harness/harness.py run "$run/recipe.json" --model "${MODEL:-opus}" --run-dir "$run/h"
code=$?
# What the school asked (GLOSSARY.md: Asked, #157), the lesson's first line where listed: written by this script, not
# the writer, so it is the owner's words whatever the run did
if [ -n "${ASKED:-}" ] && [ -f "$dir/lesson.src.json" ]; then
  python3 - "$dir/lesson.src.json" "$ASKED" <<'EOF'
import json, sys
f, asked = sys.argv[1:]
src = json.load(open(f))
src['asked'] = asked
open(f, 'w').write(json.dumps(src, ensure_ascii=False, indent=2) + '\n')
EOF
fi
echo "total: $(( $(date +%s) - t0 )) s; the lesson: $dir/lesson.md; the writer's report: $run/h/work/report.md; the review: $run/h/work/verdict.json"
exit $code
