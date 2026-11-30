#!/usr/bin/env bash
# Add the exam bank (#155) to a lesson already made: the exam stages of the make recipe (recipes/make.json, from
# exam_write: the writer writes the bank, the build checks it on every stop, an independent reader reads it, the
# writer fixes). New lessons get it inside make.sh; this is for the ones made before. Then build.sh <id> as usual
# (the voice is unchanged: the exam has no clips) and import the zip again; the kids' places are kept.
#   tools/lessons/exam.sh <id>
# Exit: 0 done, 2 stuck, 3 blocked, 1 harness error. The run's files: tools/harness/runs/<id>-exam-*/.
set -uo pipefail
cd "$(dirname "$0")/../.."
[ $# -eq 1 ] || { sed -n 2,7p "$0"; exit 2; }
id=$1
dir=tools/lessons/work/$id
[ -f "$dir/lesson.src.json" ] || { echo "no $dir/lesson.src.json: make the lesson first (make.sh)" >&2; exit 1; }
ls "$dir"/page-*.png >/dev/null 2>&1 || { echo "no pages in $dir: run pages.sh for it first" >&2; exit 1; }
t0=$(date +%s)
run=tools/harness/runs/$id-exam-$(date +%Y%m%d-%H%M%S); mkdir -p "$run"
python3 - "$run/recipe.json" "$id" <<'PY'
import json, sys
out, id_ = sys.argv[1:]
r = json.loads(open('tools/lessons/recipes/make.json').read().replace('{{id}}', id_))
r['start'] = 'exam_write'
r['name'] = 'lesson-exam'
r['limits'].update({'max_turns': 100, 'max_budget_usd': 12, 'wall_s': 2700})
open(out, 'w').write(json.dumps(r, ensure_ascii=False, indent=2))
PY
python3 tools/harness/harness.py check-recipe "$run/recipe.json" >/dev/null || { python3 tools/harness/harness.py check-recipe "$run/recipe.json"; exit 1; }
python3 tools/harness/harness.py run "$run/recipe.json" --model "${MODEL:-opus}" --run-dir "$run/h"
code=$?
echo "total: $(( $(date +%s) - t0 )) s; the bank: $dir/lesson.md («Το τεστ»); the writer's report: $run/h/work/exam-report.md; the reading: $run/h/work/exam-verdict.json"
exit $code
