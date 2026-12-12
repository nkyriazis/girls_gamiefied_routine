# Stage harness

Drives one headless Claude Code session (`claude -p`) through fixed stages with hooks. Claude
does the work; the hooks decide when a stage is finished, what comes next, and when to stop.
It's generic. The toy recipe proves it on a poem; the lesson recipe is
`tools/lessons/recipes/make.json` (write → build checks → independent reviewer → fix → the exam
bank the same way), run by `tools/lessons/make.sh`.

```bash
python3 tools/harness/harness.py run tools/harness/recipes/toy.json [--model haiku] [--run-dir DIR] [--resumes N]
python3 tools/harness/harness.py check-recipe <recipe.json>
tools/harness/test.sh [--offline | <scenario>...]     # the failure scenarios below
```

The last line of a run is always `HARNESS <status> state=… resumes=… cost=$… time=…s reason=… run=<dir>`.
The exit code is 0 for done, 2 for stuck, 3 for blocked (the agent said why) and 1 for a harness error.

## How it works

- **Driver** (`harness.py run`). It makes `runs/<session-id>/`, writes `state.json` and a
  `settings.json` that holds only this run's hooks, and starts
  `claude -p --session-id <uuid> --settings <that file> --setting-sources ""`. The empty
  `--setting-sources` means no settings file is read (user, project, local), so your own hooks
  and plugins stay out of the run and the run's hooks stay out of everything else. It also passes
  `--strict-mcp-config`, `--tools`/`--allowedTools` (the recipe's list, default Read, Write,
  Edit, Agent; no Bash), `--permission-prompts none` (anything else is denied, nothing waits),
  `--max-turns` and `--max-budget-usd`. The child gets `HARNESS_STATE` (the state file) and
  `HARNESS_RECIPE` in its environment. The driver writes a heartbeat file every 5 s. When
  claude exits with the recipe unfinished, the driver resumes the same session
  (`--resume <id>`, with the same `--settings`) up to `max_resumes` times, and gives it the
  stage's last instruction. Then it prints the status line.
- **Hooks** (`harness.py hook <Event>`): Stop, PreToolUse, SessionStart and SubagentStop. Each
  is wrapped as `python3 … || echo crashed >> hook-errors; exit 0`.
  - **Every hook** does nothing unless `HARNESS_STATE` is set. It also does nothing when stdin's
    `session_id` isn't the state's, when the heartbeat is older than `heartbeat_stale_s`, or
    when the status is already final. When the driver's pid is dead, it winds the orphan down:
    every tool is denied with "end your turn" and the next Stop is allowed. Hooks take a file
    lock on the run directory, and state is written atomically (tmp + rename).
  - **Stop** judges the current stage. In a *work* stage it runs the checks, and every check
    must exit 0. A pass moves the run to `next`. A failure stays in the stage, counts an
    attempt, and blocks with the check's output and the instruction. In a *review* stage it reads
    the verdict file and routes on it. When the recipe isn't finished, Stop returns
    `{"decision":"block","reason":…}`, and that reason is the next message the model sees.
  - **PreToolUse** denies Write, Edit and NotebookEdit outside the stage's `allow_write`. In a
    review stage, the reviewer subagent may write only the verdict, and the main agent may not
    write it at all. Bash is denied unless the stage sets `allow_bash`. Agent is denied outside
    review stages unless `allow_agent` is set. In a review stage, the hook **replaces the Agent
    call's prompt with the recipe's `brief`** and forces it to run in the foreground.
  - **SessionStart** and **SubagentStop** are logged, so a resume and a reviewer show up in
    `events.jsonl`.
- **Fail open.** If a hook raises, exits with any code, or hangs, the action is allowed. Its own
  alarm fires 5 s before the hook timeout. The failure is written to `hook-errors`, and the
  driver then ends with `error` (exit 1) instead of resuming. A Stop hook leaves a
  `stop-inflight` mark while it runs. If Claude Code kills the hook at its timeout, the mark is
  left behind, and the driver reports an error. If claude itself was killed during the hook
  (killed by a signal), the driver clears the mark and resumes.
- **Blocked.** The agent writes `blocked: <why>` to `{status_file}` (the preamble tells it how).
  The next Stop allows the stop and sets the status to blocked. A recipe can turn this off with
  `"allow_blocked": false`.
- **Caps**, so nothing loops:
  - each work stage's `max_attempts`
  - each review's `max_rounds` and `malformed_retries`
  - `max_consecutive_blocks`, counted with no stage change. Default 6. It must stay under
    Claude Code's own cap of 8 continuations, which resets on any tool call.
  - `max_idle_stops`: stops with no tool call since the last block
  - `max_resumes`, plus `wall_s` and `max_budget_usd` per claude process

Files in a run: `state.json` (stage, status, reason, attempts, rounds, malformed, blocks, tool
calls, resumes, pids), `events.jsonl` (append-only), `heartbeat`, `settings.json`,
`claude-N.json/.err` (each process's result), `hook-errors`, `hook-stderr.log`, `work/` (the
agent's files) and `agent_status`.

## Writing a recipe

```json
{
  "name": "toy",
  "start": "write",
  "cwd": "{repo}",
  "tools": ["Read", "Write", "Edit", "Agent"],
  "allow_blocked": true,
  "limits": {"max_turns": 25, "max_budget_usd": 0.5, "wall_s": 300},
  "states": {
    "write":  {"type": "work", "instruction": "Write … to {work}/poem.txt …",
               "allow_write": ["{work}/poem.txt"],
               "checks": [{"name": "format", "cmd": "python3 {harness}/recipes/check_poem.py {work}/poem.txt", "timeout_s": 20}],
               "max_attempts": 3, "next": "review"},
    "review": {"type": "review", "instruction": "Have the poem reviewed by a fresh reviewer.",
               "brief": "You are an independent reviewer. Read {work}/poem.txt. Blocking only if …",
               "verdict": "{work}/verdict.json", "fix_state": "fix",
               "max_rounds": 2, "malformed_retries": 1, "next": "done"},
    "fix":    {"type": "work", "instruction": "Fix {work}/poem.txt for the reviewer's findings …",
               "allow_write": ["{work}/poem.txt"], "checks": […], "next": "review"}
  }
}
```

- **Placeholders:** `{run}`, `{work}` (= `{run}/work`, the checks' cwd), `{repo}`,
  `{harness}` and `{status_file}`. `allow_write` entries are files or directories; a directory
  covers everything under it. `next: "done"` ends the run.
- **Review.** The harness appends the verdict format to the brief:
  `{"blocking": [...], "notes": [...]}`. An empty `blocking` list moves the run to `next`. A
  non-empty one goes to `fix_state`, and the findings go into that stage's message. After
  `max_rounds` fix rounds the run is stuck. A missing or malformed verdict is retried
  `malformed_retries` times and is then stuck. Any old verdict is moved aside when a review
  stage starts, so a review can't pass on last round's file.
- **Recheck.** A review may also have a `recheck_brief`, which must name `{findings}`. After a
  fix round the reviewer gets it instead of `brief`, with `{findings}` the blocking findings of
  that review's last round (kept in state.json as `review_findings`), so it checks those fixes
  instead of reading the whole work anew; `reviewer_briefed` in events.jsonl says `recheck`.
  Anything else a recheck needs (a diff of what the fix changed) is a file a check writes (the
  fix stage's check runs before the review starts). Why: a fresh reader of a big work reports
  the few things it happens to dwell on, so fresh rounds never reach zero
  (`docs/research/lesson-cost.md`, «Why the exam loop gets stuck»).
- **Subagents.** `tools` is one list for the whole session, so a recipe with reviews keeps
  `Agent`. A work stage without `allow_agent` refuses it (PreToolUse), and its instruction ends
  with a line saying so, so the agent doesn't spend a turn trying.
- **Limits:** see `DEFAULT_LIMITS` in harness.py. `check-recipe` refuses unknown transitions,
  a review with no brief or verdict, checks whose timeouts add up to more than
  `hook_timeout_s - 15`, and `max_consecutive_blocks >= 8`.
- **For the lesson recipe:** checks that build or test run in the Stop hook, not as the
  agent's Bash. So set `hook_timeout_s` above the longest build, give every check a
  `timeout_s`, and keep Bash off unless a stage really needs it (see Limits).

## Failure table

Every row was run for real with `claude -p --model haiku` (Claude Code 2.1.332), and
`test.sh` reruns all of them. The last full run passed 27 of 27 (8 offline, 19 live) in about 45 s of wall time, for about $0.07.
Since then (2026-12-12): 12 offline checks (the no-subagent note, the first brief, the recheck
with its findings, a recheck_brief without `{findings}` refused) and the live `recheck`, `toy`,
`review_fail` and `always_fail` passed.

| # | Scenario | Observed | |
|---|---|---|---|
| 0 | Toy recipe, happy path | write → check passes → reviewer subagent (briefed by the hook) writes the verdict → done; 11–13 s, $0.003–0.005 | pass |
| 1 | A check that always fails | 3 attempts, 2 blocks with the check's output, then `stuck` (exit 2). On the first try, without `allow_blocked:false`, the agent declared itself blocked instead (exit 3), which is also a clean end | pass |
| 2a | Stop hook raises (`HARNESS_FAULT=crash_Stop`) | stop allowed, session ends in 4 s, `error` (exit 1) "hook failed: …", no resume | pass |
| 2b | Stop hook exits 2, which would mean "block" (`exit2_Stop`) | the wrapper exits 0 and marks the crash, then `error` | pass |
| 2c | PreToolUse hook raises (`crash_PreToolUse`) | every tool call allowed (fail open), the run completes, but it reports `error`, not done | pass |
| 2d | Stop hook hangs (`hang_Stop`) | its own alarm fires 5 s before the hook timeout, then `error`, no resume (39 s) | pass |
| 2e | Stop hook hangs and ignores the alarm (`hanghard_Stop`) | Claude Code kills it at its timeout and lets the stop go through. The `stop-inflight` mark is still there, so `error` (44 s). **Before this fix**, the driver resumed twice into the same hang and reported `stuck` | pass |
| 3 | SIGKILL claude's process group mid-stage | the driver resumes the same session id. SessionStart fires with `source=resume` and the hooks are active again. The run goes on to done (resumes=1) and the state stays consistent | pass |
| 3b | SIGKILL the driver | while its pid lived, the orphaned claude went on and finished the recipe with nobody to report it. **Fixed:** the hooks now see the driver is dead, deny tools and allow the stop. The orphan was gone 6 s later | pass |
| 4 | A dead run's state.json (another session, stale heartbeat, dead pid) in the folder a new run uses | archived as `state.json.stale-*`, and the new run finishes. Offline, the hook also ignores a stale heartbeat, and the driver refuses a folder whose run is still alive | pass |
| 5 | A plain `claude -p` and a `claude -p` with the run's settings and env but its own session id, both during a run | both answered "hi" normally. The second one's Stop was logged as `foreign_session_ignored`, and the run finished unaffected | pass |
| 6 | The agent writes outside `allow_write` | denied with the reason, and it carried on to done. When the reviewer subagent tried to overwrite the poem, it was denied too (`reviewer_escape`) | pass |
| 7 | The agent declares itself blocked | stop allowed, `blocked` (exit 3) with its reason | pass |
| 8a | The reviewer writes a malformed verdict | retried once, then `stuck` "malformed 2 times" | pass |
| 8b | The reviewer writes nothing | retried once, then `stuck` "missing 2 times" | pass |
| 9 | The agent keeps stopping without doing anything | `stuck` "stopped 3 times without doing anything" in 3 s, before Claude Code's 8-cap | pass |
| 10f | A review with `recheck_brief` (`recheck`) | the first reviewer gets `brief` and blocks; after the fix the second gets the recheck with the finding, sees it fixed, and passes: done, `reviewer_briefed` recheck false then true; 28 s, $0.007 | pass |
| 10a | The review keeps blocking | 2 fix rounds, then `stuck`. Without `allow_blocked:false`, the agent saw it couldn't satisfy the review and declared itself blocked | pass |
| 10b | `--max-turns` runs out in the middle of the recipe | claude exits `error_max_turns` without a Stop event. The driver resumes with the last instruction, and the run finishes | pass |
| 10c | Is Stop fired in subagents? | No. Only SubagentStop fires for them, with `agent_id`. Stop fires for the main agent only | observed |
| 10d | Does the block reason reach the model? | Yes, as "Stop hook feedback: …". The review stage is only ever given that way, and the agent acted on it every time | observed |
| 10e | A background subagent | In a probe, the main agent stopped while its subagent was still running, and a second turn started when the task notification came. The hook now forces review subagents into the foreground, and it lets a stop through without judging it while `background_tasks` has a running task | handled |
| 11 | Can an interactive session see these hooks? | No settings file names `harness.py` (checked by `test.sh`). The hooks exist only in `runs/<id>/settings.json`, which is passed with `--settings`. A hook started without `HARNESS_STATE` does nothing. This session ran the whole suite, and none of its own tool calls ever reached a run's events | pass |

Changes to the design as given, and why:
- The writer no longer briefs the reviewer. At first the main agent wrote the subagent's
  prompt, and it quietly "fixed" the briefs it didn't like: a reviewer told to write nothing
  was told to write a passing verdict, so scenario 8 ended `done`. The PreToolUse hook now
  swaps in the recipe's `brief` word for word. This matters most for the lesson recipe, where
  the writer must not be able to soften its own review.
- The heartbeat is a file of its own, not a field in state.json, so the driver never contends
  for the state lock.
- Added: the hook's own alarm and the `stop-inflight` mark (2e), the dead-driver wind-down
  (3b), `max_idle_stops` beside `max_consecutive_blocks` (9), `allow_blocked`, Bash denied by
  default, and Agent outside reviews denied.
- The driver exits 1 when no harness hook ever ran in the session, so a settings file that
  didn't load can't look like a quiet success.

## Limits (footguns not closed)

- **Bash can't be confined by path.** Leave it off (the default). A stage that needs a build
  should put the build in its checks, which the hook runs. With `allow_bash`, a command can
  write anywhere the user can.
- **Reads aren't confined by the harness.** `--permission-prompts none` limits reads to cwd
  and the `--add-dir` directories (the repo and the run). `~/.claude` memory and CLAUDE.md
  still load into the session, and so do the user-level ones, as in any `claude -p`.
  `--bare` would skip them, but it also drops OAuth login.
- **A Stop hook killed at its timeout can't stop the stop.** Claude Code discards its output and
  the session ends. The harness reports `error` but can't take the stop back. Keep
  `hook_timeout_s` well above the slowest check.
- **A dead driver isn't seen at once.** The orphan winds down at its next tool call or stop. A
  model call already under way finishes first (6 s here). Nothing sends the run's result
  anywhere: `state.json` says `running` until a new run in that folder archives it.
- **Killing claude in the middle of a stage** can leave that stage's work half done, for
  example a verdict moved aside before the state was saved. The resume is consistent but may
  spend one retry (a "missing verdict"). The caps still hold.
- **Budgets are per process.** Each resume gets `max_turns` and `max_budget_usd` again, so the
  worst case is (`max_resumes`+1) × budget.
- **`--max-turns` ends the turn without a Stop event.** The stage is judged only after the
  resume.
- **The model can game a check.** The harness only routes on exit codes and the verdict file.
  Checks have to test the work itself, and the reviewer's brief has to be specific.
- **Undocumented flag.** `--max-turns` isn't in `claude --help` (2.1.332), but it works.
  `--setting-sources ""` works too. Recheck both after a CLI update. `test.sh toy turns`
  covers them.
