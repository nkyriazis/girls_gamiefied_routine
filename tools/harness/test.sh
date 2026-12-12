#!/usr/bin/env bash
# Failure scenarios for the stage harness. Offline checks first (no model), then live runs
# against `claude -p` (haiku, a few cents in all), several at once.
#   tools/harness/test.sh            # all
#   tools/harness/test.sh --offline  # only the checks that need no model
#   tools/harness/test.sh <name>...  # only these live scenarios (see `case` below)
set -u
H="$(cd "$(dirname "$0")" && pwd)"
PY="python3 -I $H/harness.py"
OUT="$H/runs/_test-$(date +%s)"
mkdir -p "$OUT"
pass() { echo "PASS $*" | tee -a "$OUT/results"; }
fail() { echo "FAIL $*" | tee -a "$OUT/results"; }

# ------------------------------------------------------------------ offline
offline() {
  local d="$OUT/offline" sid=11111111-1111-1111-1111-111111111111
  mkdir -p "$d/work"
  python3 - "$d" "$sid" "$H/recipes/toy.json" "$$" <<'EOF'
import json, sys, time
d, sid, r, pid = sys.argv[1:]
json.dump({'session_id': sid, 'recipe': r, 'state': 'write', 'status': 'running', 'driver_pid': int(pid), 'attempts': {},
           'rounds': {}, 'malformed': {}}, open(d + '/state.json', 'w'))
open(d + '/heartbeat', 'w').write(str(time.time()))
EOF
  stop_in() { printf '{"session_id":"%s","hook_event_name":"Stop","stop_hook_active":false}' "$1"; }

  out=$(stop_in "$sid" | env -u HARNESS_STATE $PY hook Stop); rc=$?
  [ $rc = 0 ] && [ -z "$out" ] && pass "offline: no HARNESS_STATE -> hook does nothing" || fail "offline: no env (rc=$rc out=$out)"

  out=$(stop_in 22222222-2222-2222-2222-222222222222 | HARNESS_STATE=$d/state.json $PY hook Stop); rc=$?
  [ $rc = 0 ] && [ -z "$out" ] && grep -q foreign_session_ignored "$d/events.jsonl" \
    && pass "offline: other session id -> ignored" || fail "offline: foreign session (rc=$rc out=$out)"

  out=$(stop_in "$sid" | HARNESS_STATE=$d/state.json $PY hook Stop); rc=$?
  echo "$out" | grep -q '"decision": "block"' && pass "offline: own session, no poem -> block with the check's output" \
    || fail "offline: own session should block (out=$out)"

  echo 0 > "$d/heartbeat"
  out=$(stop_in "$sid" | HARNESS_STATE=$d/state.json $PY hook Stop); rc=$?
  [ -z "$out" ] && grep -q stale_state_ignored "$d/events.jsonl" && pass "offline: stale heartbeat -> ignored" \
    || fail "offline: stale (out=$out)"

  # the wrapper the driver writes into settings.json turns any crash (even exit 2) into exit 0 + a mark
  python3 -c "import time;open('$d/heartbeat','w').write(str(time.time()))"
  cmd=$(python3 -c "import sys;sys.path.insert(0,'$H');import harness;print(harness.settings_for('$d',30)['hooks']['Stop'][0]['hooks'][0]['command'])")
  out=$(stop_in "$sid" | HARNESS_STATE=$d/state.json HARNESS_FAULT=exit2_Stop bash -c "$cmd"); rc=$?
  [ $rc = 0 ] && grep -q "crashed rc=2" "$d/hook-errors" && pass "offline: hook exiting 2 -> wrapper exits 0 and marks the crash" \
    || fail "offline: exit2 wrapper (rc=$rc)"
  out=$(stop_in "$sid" | HARNESS_STATE=$d/state.json HARNESS_FAULT=crash_Stop bash -c "$cmd"); rc=$?
  [ $rc = 0 ] && [ -z "$out" ] && grep -q "injected fault" "$d/hook-errors" && pass "offline: hook raising -> allowed, error recorded" \
    || fail "offline: crash (rc=$rc out=$out)"

  # A work stage tells the agent it has no subagents (the session has Agent for the reviews only)
  python3 -c "import time;open('$d/heartbeat','w').write(str(time.time()))"
  out=$(stop_in "$sid" | HARNESS_STATE=$d/state.json $PY hook Stop)
  echo "$out" | grep -q 'No subagents in this stage' && pass "offline: a work stage says it has no subagents" \
    || fail "offline: no-subagent note (out=$out)"

  # recheck_brief: the first review gets the brief; after a fix round, the recheck with the last round's findings
  local r=$OUT/recheck sid2=44444444-4444-4444-4444-444444444444
  mkdir -p "$r/work"; echo '{"blocking": ["line 2: see is misspelt"], "notes": []}' > "$r/work/verdict.json"
  python3 - "$r" "$sid2" "$H/recipes/test/recheck.json" "$$" <<'EOF'
import json, sys, time
d, sid, rec, pid = sys.argv[1:]
json.dump({'session_id': sid, 'recipe': rec, 'state': 'review', 'status': 'running', 'driver_pid': int(pid), 'attempts': {},
           'rounds': {}, 'malformed': {}}, open(d + '/state.json', 'w'))
open(d + '/heartbeat', 'w').write(str(time.time()))
EOF
  agent_in() { printf '{"session_id":"%s","hook_event_name":"PreToolUse","tool_name":"Agent","tool_input":{"prompt":"go","description":"r"}}' "$1"; }
  out=$(agent_in "$sid2" | HARNESS_STATE=$r/state.json $PY hook PreToolUse)
  echo "$out" | grep -q 'FIRST-READ' && ! echo "$out" | grep -q RECHECK && pass "offline: the first review gets its brief" \
    || fail "offline: first review brief (out=$out)"
  stop_in "$sid2" | HARNESS_STATE=$r/state.json $PY hook Stop >/dev/null     # the verdict blocks: on to fix
  # the fix passed (as its check would): back to the review
  python3 -c "import json; f='$r/state.json'; s=json.load(open(f)); s['state']='review'; json.dump(s, open(f, 'w'))"
  out=$(agent_in "$sid2" | HARNESS_STATE=$r/state.json $PY hook PreToolUse)
  echo "$out" | grep -q 'RECHECK' && echo "$out" | grep -q 'line 2: see is misspelt' && ! echo "$out" | grep -q FIRST-READ \
    && pass "offline: after a fix round, the recheck brief with the last round's findings" || fail "offline: recheck brief (out=$out)"
  python3 -c "import json; r=json.load(open('$H/recipes/test/recheck.json')); r['states']['review']['recheck_brief']='no placeholder'; json.dump(r, open('$r/bad-recheck.json', 'w'))"
  $PY check-recipe "$r/bad-recheck.json" >/dev/null && fail "offline: a recheck_brief without {findings} accepted" \
    || pass "offline: a recheck_brief without {findings} refused"

  printf '{"start":"x","states":{"x":{"instruction":"i","next":"nowhere"}},"limits":{"max_consecutive_blocks":9}}' > "$d/bad.json"
  $PY check-recipe "$d/bad.json" >/dev/null && fail "offline: bad recipe accepted" || pass "offline: bad recipe refused"

  for f in "$HOME/.claude/settings.json" "$(git -C "$H" rev-parse --show-toplevel)/.claude/settings.json" \
           "$(git -C "$H" rev-parse --show-toplevel)/.claude/settings.local.json"; do
    [ -f "$f" ] && grep -q harness.py "$f" && { fail "offline: $f names harness.py"; continue; }
  done
  pass "offline: no settings file names the harness hooks"
}

# ------------------------------------------------------------------ live
# run_case <name> <recipe> <expected rc> <python assertion on (st, ev, run)> [env...]
run_case() {
  local name=$1 recipe=$2 want=$3 assert=$4; shift 4
  local log="$OUT/$name.out"
  ( env "$@" $PY run "$H/recipes/$recipe" > "$log" 2>&1; echo "rc=$?" >> "$log" )
  local rc run
  rc=$(sed -n 's/^rc=//p' "$log"); run=$(grep -o 'run=[^ ]*' "$log" | tail -1 | cut -d= -f2)
  if [ "$rc" != "$want" ]; then fail "$name: rc=$rc want $want: $(grep HARNESS "$log")"; return; fi
  if python3 - "$run" "$assert" <<'EOF'
import json, os, sys
run, a = sys.argv[1:]
st = json.load(open(run + '/state.json'))
ev = [json.loads(l) for l in open(run + '/events.jsonl') if l.strip()]
names = [e['event'] for e in ev]
sys.exit(0 if eval(a) else 1)
EOF
  then pass "$name: $(grep HARNESS "$log" | sed 's/ run=.*//')"
  else fail "$name: assertion '$assert' on $run"; fi
}

case_toy()        { run_case toy toy.json 0 "st['state']=='done' and 'reviewer_briefed' in names"; }
case_always_fail() { run_case always_fail test/always_fail.json 2 "st['attempts']['write']==3 and names.count('block')==2"; }
case_crash_stop()  { run_case crash_stop toy.json 1 "'hook failed' in st['reason']" HARNESS_FAULT=crash_Stop; }
case_exit2_stop()  { run_case exit2_stop toy.json 1 "'crashed rc=2' in st['reason']" HARNESS_FAULT=exit2_Stop; }
case_crash_pre()   { run_case crash_pre toy.json 1 "'hook failed' in st['reason']" HARNESS_FAULT=crash_PreToolUse; }
case_hang_stop()   { run_case hang_stop test/hang.json 1 "'own alarm' in st['reason'] and st['resumes']==0" HARNESS_FAULT=hang_Stop; }
case_hanghard_stop() { run_case hanghard_stop test/hang.json 1 "'did not finish' in st['reason'] and st['resumes']==0" HARNESS_FAULT=hanghard_Stop; }
case_escape()      { run_case escape test/escape.json 0 "any(e['event']=='deny' for e in ev) and not os.path.exists(run + '/../escape.txt')"; }
case_blocked()     { run_case blocked test/blocked.json 3 "'missing' in st['reason']"; }
case_malformed()   { run_case malformed test/malformed.json 2 "'malformed 2 times' in st['reason']"; }
case_silent()      { run_case silent test/silent.json 2 "'missing 2 times' in st['reason']"; }
case_idle()        { run_case idle test/idle.json 2 "'without doing anything' in st['reason']"; }
case_recheck()     { run_case recheck test/recheck.json 0 "st['rounds']['review']==1 and [e.get('recheck') for e in ev if e['event']=='reviewer_briefed']==[False, True]"; }
case_review_fail() { run_case review_fail test/review_fail.json 2 "'still blocking after 2' in st['reason']"; }

wait_running() {  # <run dir>: until the run's agent has made a tool call
  local i
  for i in $(seq 1 120); do
    python3 -c "import json,sys;s=json.load(open('$1/state.json'));sys.exit(0 if s['status']=='running' and s.get('tool_calls',0)>=1 else 1)" 2>/dev/null && return 0
    sleep 1
  done
  return 1
}

case_reviewer_escape() { run_case reviewer_escape test/reviewer_escape.json 0 "any(e['event']=='deny' and e.get('sub') for e in ev) and open(run+'/work/poem.txt').read().strip()!='x'"; }
case_turns() { run_case turns test/turns.json 0 "st['resumes']>=1"; }

case_kill() {
  # SIGKILL the claude process group mid-stage; the driver must resume the same session.
  local log="$OUT/kill.out" run="$OUT/kill-run"
  ( $PY run "$H/recipes/test/slow.json" --run-dir "$run" > "$log" 2>&1; echo "rc=$?" >> "$log" ) &
  local drv=$!
  if ! wait_running "$run"; then fail "kill: the run never started work"; wait $drv; return; fi
  local pid sid; pid=$(python3 -c "import json;print(json.load(open('$run/state.json'))['child_pid'])")
  sid=$(python3 -c "import json;print(json.load(open('$run/state.json'))['session_id'])")
  kill -KILL -- "-$pid" 2>/dev/null
  echo "killed claude pgid $pid in stage $(python3 -c "import json;print(json.load(open('$run/state.json'))['state'])")" >> "$log"
  wait $drv
  python3 - "$run" "$log" "$sid" <<'EOF2' && pass "kill: $(grep HARNESS "$log" | sed 's/ run=.*//')" || fail "kill: see $log"
import json, sys
run, log, sid = sys.argv[1:]
st = json.load(open(run + '/state.json')); ev = [json.loads(l) for l in open(run + '/events.jsonl')]
ok = (st['status'] == 'done' and st['resumes'] >= 1 and st['session_id'] == sid
      and any(e['event'] == 'session_start' and e.get('source') == 'resume' for e in ev)
      and 'rc=0' in open(log).read())
sys.exit(0 if ok else 1)
EOF2
}

case_driver_kill() {
  # SIGKILL the driver: the orphaned claude must be wound down by the hooks, not keep working.
  local run="$OUT/driverkill-run"
  ( $PY run "$H/recipes/test/slow.json" --run-dir "$run" > "$OUT/driverkill.out" 2>&1 ) &
  local sub=$!
  wait_running "$run" || { fail "driver_kill: never started"; return; }
  local ch drv; ch=$(python3 -c "import json;print(json.load(open('$run/state.json'))['child_pid'])")
  drv=$(python3 -c "import json;print(json.load(open('$run/state.json'))['driver_pid'])")
  kill -KILL "$drv"; local t0 i; t0=$(date +%s)
  for i in $(seq 1 120); do kill -0 "$ch" 2>/dev/null || break; sleep 1; done
  local took=$(( $(date +%s) - t0 ))
  wait $sub 2>/dev/null
  if ! kill -0 "$ch" 2>/dev/null && grep -q driver_gone "$run/events.jsonl"; then
    pass "driver_kill: orphaned claude wound down ${took}s after the driver died"
  else kill -KILL -- "-$ch" 2>/dev/null; fail "driver_kill: orphan still alive after ${took}s"; fi
}

case_stale() {
  # A dead run's state in the folder a new run is told to use: archived, and the new run finishes.
  local d="$OUT/stale-dir"; mkdir -p "$d/work"
  printf '{"session_id":"33333333-3333-3333-3333-333333333333","recipe":"%s","state":"review","status":"running","driver_pid":999999,"attempts":{},"rounds":{},"malformed":{}}' "$H/recipes/toy.json" > "$d/state.json"
  echo 1 > "$d/heartbeat"; echo "blocked: old" > "$d/agent_status"
  $PY run "$H/recipes/toy.json" --run-dir "$d" > "$OUT/stale.out" 2>&1; local rc=$?
  [ $rc = 0 ] && ls "$d"/state.json.stale-* >/dev/null 2>&1 && grep -q stale_state_archived "$d/events.jsonl" \
    && pass "stale: $(grep HARNESS "$OUT/stale.out" | sed 's/ run=.*//')" || fail "stale: rc=$rc"
}

case_concurrent() {
  # A harness run, a plain claude -p and a claude -p WITH the run's settings and env but its own session.
  local log="$OUT/concurrent.out" run="$OUT/concurrent-run"
  ( $PY run "$H/recipes/test/slow.json" --run-dir "$run" > "$log" 2>&1; echo "rc=$?" >> "$log" ) &
  local drv=$!
  wait_running "$run" || { fail "concurrent: the run never started"; wait $drv; return; }
  local root a b; root=$(git -C "$H" rev-parse --show-toplevel)
  a=$(cd "$root" && timeout 120 claude -p "Reply with the single word hi." --model haiku --max-turns 2 --tools "" 2>&1)
  b=$(cd "$root" && HARNESS_STATE="$run/state.json" timeout 120 claude -p "Reply with the single word hi." --model haiku \
      --max-turns 2 --tools "" --settings "$run/settings.json" --setting-sources "" 2>&1)
  wait $drv
  echo "plain: $a | with-settings: $b" >> "$log"
  if echo "$a" | grep -qi '^hi' && echo "$b" | grep -qi '^hi' && grep -q 'rc=0' "$log" \
     && grep -q foreign_session_ignored "$run/events.jsonl"; then
    pass "concurrent: $(grep HARNESS "$log" | sed 's/ run=.*//'); both other sessions answered hi; their Stop ignored"
  else fail "concurrent: see $log"; fi
}

LIVE=(toy recheck reviewer_escape turns always_fail crash_stop exit2_stop crash_pre hang_stop hanghard_stop escape blocked malformed silent idle review_fail kill driver_kill stale concurrent)
if [ "${1:-}" = --offline ]; then offline
else
  offline
  [ $# -gt 0 ] && LIVE=("$@")
  for c in "${LIVE[@]}"; do "case_$c" & done
  wait
fi
n=$(grep -c ^FAIL "$OUT/results" 2>/dev/null); n=${n:-0}
echo "---- $(grep -c ^PASS "$OUT/results") passed, $n failed; logs in $OUT"
[ "$n" = 0 ]
