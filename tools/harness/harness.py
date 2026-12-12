#!/usr/bin/env python3
"""Hook-driven stage harness for one headless Claude Code session.

  harness.py run <recipe.json> [--model M] [--run-dir DIR] [--resumes N]
  harness.py hook <Event>          (called by Claude Code, never by hand)
  harness.py check-recipe <recipe.json>

Hooks exist only in the settings file the driver generates for its own `claude -p`
process (--settings, with --setting-sources "" so no settings file is read).
A hook acts only when HARNESS_STATE is set (the driver's env) and stdin's session_id
is the state's. Every hook fails open: an error is recorded and the action allowed.
See README.md.
"""
import fcntl
import json
import os
import shlex
import signal
import subprocess
import sys
import threading
import time
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
WRITE_TOOLS = {'Write': 'file_path', 'Edit': 'file_path', 'MultiEdit': 'file_path',
               'NotebookEdit': 'notebook_path'}
TERMINAL = {'done', 'stuck', 'blocked', 'error'}
DEFAULT_TOOLS = ['Read', 'Write', 'Edit', 'Agent']
EXIT = {'done': 0, 'stuck': 2, 'blocked': 3, 'error': 1}
DEFAULT_LIMITS = {
    'max_consecutive_blocks': 6,   # blocks with no state change; Claude Code's own cap is 8
    'max_idle_stops': 2,           # stops with no tool call since the last block
    'heartbeat_stale_s': 60,
    'max_resumes': 2,
    'max_turns': 40,               # per claude process
    'max_budget_usd': 1.0,         # per claude process
    'wall_s': 900,                 # per claude process, then killed (counts as a death)
    'hook_timeout_s': 300,
    'check_timeout_s': 120,
}


# ---------------------------------------------------------------- small helpers

def now():
    return time.time()


def read_json(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_json_atomic(path, data):
    tmp = '%s.tmp-%d' % (path, os.getpid())
    with open(tmp, 'w') as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def append_event(run_dir, event, **fields):
    rec = {'ts': round(now(), 3), 'event': event}
    rec.update(fields)
    with open(os.path.join(run_dir, 'events.jsonl'), 'a') as f:
        f.write(json.dumps(rec, ensure_ascii=False) + '\n')


class Locked:
    """Exclusive lock on the run directory for a read-modify-write of state.json."""
    def __init__(self, run_dir):
        self.path = os.path.join(run_dir, '.lock')

    def __enter__(self):
        self.f = open(self.path, 'a')
        fcntl.flock(self.f, fcntl.LOCK_EX)
        return self

    def __exit__(self, *a):
        fcntl.flock(self.f, fcntl.LOCK_UN)
        self.f.close()


def load_recipe(path):
    with open(path) as f:
        r = json.load(f)
    r.setdefault('limits', {})
    lim = dict(DEFAULT_LIMITS)
    lim.update(r['limits'])
    r['limits'] = lim
    return r


def recipe_problems(r):
    p = []
    states = r.get('states') or {}
    if r.get('start') not in states:
        p.append('start must name a state')
    for name, s in states.items():
        t = s.get('type', 'work')
        if t not in ('work', 'review'):
            p.append('%s: type must be work or review' % name)
        if t == 'work' and not s.get('instruction'):
            p.append('%s: no instruction' % name)
        if t == 'review' and not s.get('brief'):
            p.append('%s: review needs a brief (the reviewer subagent\'s prompt)' % name)
        targets = [s.get('next')] + ([s.get('fix_state')] if t == 'review' else [])
        for tgt in targets:
            if tgt != 'done' and tgt not in states:
                p.append('%s: transition to unknown state %r' % (name, tgt))
        if t == 'review' and not s.get('verdict'):
            p.append('%s: review needs a verdict path' % name)
        if s.get('recheck_brief') and (t != 'review' or '{findings}' not in s['recheck_brief']):
            p.append('%s: recheck_brief is for a review, and names {findings} (the last round\'s)' % name)
        tsum = sum(c.get('timeout_s', r['limits']['check_timeout_s']) for c in s.get('checks', []))
        if tsum + 15 > r['limits']['hook_timeout_s']:
            p.append('%s: checks may run %ss, over hook_timeout_s - 15' % (name, tsum))
    if r['limits']['max_consecutive_blocks'] >= 8:
        p.append('max_consecutive_blocks must stay under Claude Code\'s own cap of 8')
    return p


def subst(text, ctx):
    for k, v in ctx.items():
        text = text.replace('{%s}' % k, v)
    return text


def ctx_for(run_dir):
    return {'run': run_dir, 'work': os.path.join(run_dir, 'work'), 'repo': REPO,
            'harness': HERE, 'status_file': os.path.join(run_dir, 'agent_status')}


def real(p):
    return os.path.realpath(p)


# ---------------------------------------------------------------- state machine

NO_AGENT = ('\n\n(No subagents in this stage: the Agent tool is refused here, so do the work yourself. '
            'The session has it only for the review stages.)')


def instruction(recipe, state_name, ctx):
    s = recipe['states'][state_name]
    if s.get('type', 'work') == 'work' and 'Agent' in recipe.get('tools', DEFAULT_TOOLS) and not s.get('allow_agent'):
        return subst(s['instruction'], ctx) + NO_AGENT
    if s.get('type') == 'review':
        return subst(s.get('instruction') or '', ctx) + (
            '\n\nLaunch the reviewer now: call the Agent tool once (subagent_type "general-purpose"). '
            'The harness replaces your prompt with its own reviewer brief, so a one-line prompt is enough. '
            'Do not review it yourself and do not write %s. When the subagent has returned, end your turn.'
            % subst(s['verdict'], ctx))
    return subst(s['instruction'], ctx)


def reviewer_brief(recipe, state_name, ctx, st=None):
    """The reviewer's prompt. After a fix round, a review with `recheck_brief` gets that instead, with {findings}
    the blocking findings of its last round, so the reviewer checks those fixes rather than reading it all anew."""
    s = recipe['states'][state_name]
    last = ((st or {}).get('review_findings') or {}).get(state_name)
    brief = s['brief']
    if s.get('recheck_brief') and last and (st or {}).get('rounds', {}).get(state_name, 0) > 0:
        brief = s['recheck_brief'].replace('{findings}', '\n'.join('- ' + f for f in last))
    return subst(brief, ctx) + (
        '\n\nWrite your verdict as JSON to %s, exactly this shape: '
        '{"blocking": ["<a finding that must be fixed>", ...], "notes": ["<optional>"]}. '
        'An empty "blocking" list means it passes. Write no other file. Then reply with one line.'
        % subst(s['verdict'], ctx))


def enter_state(st, recipe, name, run_dir, ctx):
    """Move to state `name` (or done). Archives a stale verdict so a review must write a fresh one."""
    prev = st['state']
    st['state'] = name
    st['consecutive_blocks'] = 0
    if name == 'done':
        st['status'] = 'done'
        st['reason'] = 'recipe finished'
    else:
        s = recipe['states'][name]
        if s.get('type') == 'review':
            st.pop('findings', None)
            v = subst(s['verdict'], ctx)
            if os.path.exists(v):
                os.replace(v, '%s.old-%d' % (v, int(now() * 1000)))
    append_event(run_dir, 'transition', frm=prev, to=name)


def evaluate(st, recipe, run_dir, ctx):
    """Judge the current state. Returns (feedback, progressed). Mutates st."""
    name = st['state']
    s = recipe['states'][name]
    lim = recipe['limits']
    if s.get('type', 'work') == 'work':
        for c in s.get('checks', []):
            cmd = subst(c['cmd'], ctx)
            try:
                p = subprocess.run(cmd, shell=True, cwd=ctx['work'], capture_output=True, text=True,
                                   timeout=c.get('timeout_s', lim['check_timeout_s']))
                rc, out = p.returncode, (p.stdout + p.stderr)
            except subprocess.TimeoutExpired:
                rc, out = 124, 'check timed out after %ss' % c.get('timeout_s', lim['check_timeout_s'])
            append_event(run_dir, 'check', state=name, check=c.get('name', cmd), rc=rc, out=out[-500:])
            if rc != 0:
                n = st['attempts'].get(name, 0) + 1
                st['attempts'][name] = n
                mx = s.get('max_attempts', 3)
                if n >= mx:
                    st['status'] = 'stuck'
                    st['reason'] = 'check %r failed %d/%d times' % (c.get('name', cmd), n, mx)
                    return None, False
                return ('Check %r failed (attempt %d of %d). Its output:\n%s\n\nFix it and end your turn.'
                        % (c.get('name', cmd), n, mx, out[-3000:].strip() or '(no output)')), False
        enter_state(st, recipe, s['next'], run_dir, ctx)
        return None, True

    # review
    vpath = subst(s['verdict'], ctx)
    verdict = read_json(vpath)
    ok = (isinstance(verdict, dict) and isinstance(verdict.get('blocking'), list)
          and all(isinstance(x, (str, dict)) for x in verdict['blocking']))
    if not ok:
        n = st['malformed'].get(name, 0) + 1
        st['malformed'][name] = n
        mx = s.get('malformed_retries', 1)
        what = 'missing' if not os.path.exists(vpath) else 'malformed'
        append_event(run_dir, 'verdict_bad', state=name, what=what, n=n)
        if n > mx:
            st['status'] = 'stuck'
            st['reason'] = 'review verdict %s %d times' % (what, n)
            return None, False
        return ('The verdict file %s is %s. Launch the reviewer subagent again (retry %d of %d).'
                % (vpath, what, n, mx)), False
    blocking = verdict['blocking']
    append_event(run_dir, 'verdict', state=name, blocking=len(blocking))
    if not blocking:
        enter_state(st, recipe, s['next'], run_dir, ctx)
        return None, True
    r = st['rounds'].get(name, 0) + 1
    st['rounds'][name] = r
    if r > s.get('max_rounds', 2):
        st['status'] = 'stuck'
        st['reason'] = 'review still blocking after %d fix rounds' % (r - 1)
        return None, False
    st['findings'] = [x if isinstance(x, str) else json.dumps(x, ensure_ascii=False) for x in blocking]
    st.setdefault('review_findings', {})[name] = st['findings']   # for its recheck_brief, next round
    enter_state(st, recipe, s['fix_state'], run_dir, ctx)
    return ('The reviewer found blocking problems (round %d):\n- %s' % (r, '\n- '.join(st['findings']))), True


# ---------------------------------------------------------------- hooks

def hook_ctx():
    """(state_path, run_dir) when this process belongs to a harness run, else None."""
    sp = os.environ.get('HARNESS_STATE')
    if not sp or not os.path.exists(sp):
        return None
    return sp, os.path.dirname(sp)


def heartbeat_age(run_dir):
    try:
        return now() - float(open(os.path.join(run_dir, 'heartbeat')).read().strip())
    except (OSError, ValueError):
        return 1e9


def hook_main(event):
    data = json.loads(sys.stdin.read() or '{}')
    hc = hook_ctx()
    if not hc:
        return None
    sp, run_dir = hc
    fault = os.environ.get('HARNESS_FAULT', '')
    with Locked(run_dir):
        st = read_json(sp)
        if not st:
            return None
        sid = data.get('session_id')
        if sid != st.get('session_id'):
            append_event(run_dir, 'foreign_session_ignored', hook=event, caller=sid)
            return None
        recipe = load_recipe(st['recipe'])
        ctx = ctx_for(run_dir)
        age = heartbeat_age(run_dir)
        if age > recipe['limits']['heartbeat_stale_s']:
            append_event(run_dir, 'stale_state_ignored', hook=event, heartbeat_age=round(age))
            return None
        if st['status'] in TERMINAL:
            return None
        if not pid_alive(st.get('driver_pid')):
            # an orphan: its driver is gone, so nobody will read the outcome. Wind it down.
            append_event(run_dir, 'driver_gone', hook=event)
            if event == 'PreToolUse':
                return deny('The harness driver has exited; end your turn now.')
            return None
        if fault == 'crash_' + event:
            raise RuntimeError('injected fault in %s hook' % event)
        if fault == 'exit2_' + event:
            os._exit(2)          # what a bare crash with exit 2 would do: the wrapper must neutralise it
        if fault == 'hang_' + event:
            time.sleep(10 ** 6)
        if fault == 'hanghard_' + event:      # a hang the hook's own alarm can't catch
            signal.alarm(0)
            time.sleep(10 ** 6)

        if event == 'PreToolUse':
            return pre_tool_use(data, st, recipe, run_dir, ctx, sp)
        if event == 'Stop':
            return stop(data, st, recipe, run_dir, ctx, sp)
        if event == 'SessionStart':
            append_event(run_dir, 'session_start', source=data.get('source'))
            if data.get('source') == 'resume':
                return {'hookSpecificOutput': {'hookEventName': 'SessionStart', 'additionalContext':
                        '[harness] Resumed. Current stage: %s.' % st['state']}}
            return None
        if event == 'SubagentStop':
            append_event(run_dir, 'subagent_stop', agent_type=data.get('agent_type'),
                         last=(data.get('last_assistant_message') or '')[:200])
            return None
    return None


def deny(reason):
    return {'hookSpecificOutput': {'hookEventName': 'PreToolUse', 'permissionDecision': 'deny',
                                   'permissionDecisionReason': '[harness] ' + reason}}


def pre_tool_use(data, st, recipe, run_dir, ctx, sp):
    tool = data.get('tool_name', '')
    ti = data.get('tool_input') or {}
    sub = bool(data.get('agent_id'))
    s = recipe['states'][st['state']]
    st['tool_calls'] = st.get('tool_calls', 0) + 1
    write_json_atomic(sp, st)
    if tool == 'Bash' and not s.get('allow_bash'):
        append_event(run_dir, 'deny', tool=tool, why='no bash in this stage')
        return deny('Bash is not allowed in stage %s.' % st['state'])
    if tool == 'Agent' and not sub:
        if s.get('type') != 'review' and not s.get('allow_agent'):
            append_event(run_dir, 'deny', tool=tool, why='no subagents in this stage')
            return deny('Stage %s does not use subagents.' % st['state'])
        if s.get('type') == 'review':
            # The harness, not the writer, briefs the reviewer: verbatim, in the foreground.
            ti = dict(ti, prompt=reviewer_brief(recipe, st['state'], ctx, st), subagent_type='general-purpose',
                      run_in_background=False, description='harness reviewer')
            append_event(run_dir, 'reviewer_briefed', recheck=st.get('rounds', {}).get(st['state'], 0) > 0
                         and bool(recipe['states'][st['state']].get('recheck_brief')))
            return {'hookSpecificOutput': {'hookEventName': 'PreToolUse', 'permissionDecision': 'allow',
                                           'updatedInput': ti}}
        return None
    if tool not in WRITE_TOOLS:
        return None
    path = ti.get(WRITE_TOOLS[tool]) or ''
    target = real(path if os.path.isabs(path) else os.path.join(data.get('cwd') or ctx['work'], path))
    status_file = real(ctx['status_file'])
    if target == status_file and not sub and recipe.get('allow_blocked', True):
        return None
    if s.get('type') == 'review':
        verdict = real(subst(s['verdict'], ctx))
        allowed = [verdict] if sub else [real(subst(p, ctx)) for p in s.get('allow_write', [])
                                         if real(subst(p, ctx)) != verdict]
        if not sub and target == verdict:
            append_event(run_dir, 'deny', tool=tool, path=target, why='main agent wrote verdict')
            return deny('Only the reviewer subagent writes the verdict %s.' % verdict)
    else:
        allowed = [real(subst(p, ctx)) for p in s.get('allow_write', [])]
    for a in allowed:
        if target == a or target.startswith(a.rstrip('/') + '/'):
            return None
    append_event(run_dir, 'deny', tool=tool, path=target, sub=sub, why='outside allowed paths')
    return deny('Stage %s may write only %s; %s is outside. Keep working within those paths.'
                % (st['state'], ', '.join(allowed) or 'nothing', target))


def stop(data, st, recipe, run_dir, ctx, sp):
    lim = recipe['limits']
    tools_since = st.get('tool_calls', 0) - st.get('tool_calls_at_last_stop', 0)
    st['tool_calls_at_last_stop'] = st.get('tool_calls', 0)
    running_bg = [t for t in (data.get('background_tasks') or []) if t.get('status') == 'running']
    append_event(run_dir, 'stop', state=st['state'], stop_hook_active=data.get('stop_hook_active'),
                 tools_since=tools_since, bg=len(running_bg))

    def finish(out):
        write_json_atomic(sp, st)
        return out

    if running_bg:   # its notification will start the next turn; judge then
        append_event(run_dir, 'stop_waiting_background')
        return finish(None)
    status = ''
    try:
        status = open(ctx['status_file']).read().strip()
    except OSError:
        pass
    if status.lower().startswith('blocked') and recipe.get('allow_blocked', True):
        st['status'] = 'blocked'
        st['reason'] = status.split(':', 1)[-1].strip() or 'agent declared blocked'
        append_event(run_dir, 'blocked', reason=st['reason'])
        return finish(None)

    if tools_since == 0 and st.get('blocks', 0) > 0:
        st['idle_stops'] = st.get('idle_stops', 0) + 1
        if st['idle_stops'] > lim['max_idle_stops']:
            st['status'] = 'stuck'
            st['reason'] = 'agent stopped %d times without doing anything' % st['idle_stops']
            append_event(run_dir, 'stuck', reason=st['reason'])
            return finish(None)
    elif tools_since:
        st['idle_stops'] = 0

    feedback, _ = evaluate(st, recipe, run_dir, ctx)
    if st['status'] in TERMINAL:
        append_event(run_dir, st['status'], reason=st.get('reason'))
        return finish(None)
    st['consecutive_blocks'] = st.get('consecutive_blocks', 0) + 1
    if st['consecutive_blocks'] > lim['max_consecutive_blocks']:
        st['status'] = 'stuck'
        st['reason'] = '%d blocks in stage %s without progress' % (st['consecutive_blocks'] - 1, st['state'])
        append_event(run_dir, 'stuck', reason=st['reason'])
        return finish(None)
    st['blocks'] = st.get('blocks', 0) + 1
    text = instruction(recipe, st['state'], ctx)
    if st['state'] != 'done' and recipe['states'][st['state']].get('type', 'work') == 'work' and st.get('findings') \
            and not feedback:
        feedback = 'Reviewer findings to fix:\n- ' + '\n- '.join(st['findings'])
    reason = '[harness] Stage: %s.\n%s\n\n%s' % (st['state'], (feedback or ''), text)
    st['last_reason'] = reason
    append_event(run_dir, 'block', state=st['state'], n=st['consecutive_blocks'])
    return finish({'decision': 'block', 'reason': reason})


class HookTimeout(Exception):
    pass


def hook_entry(event, timeout_s=None):
    """Fail open: any error is recorded for the driver, and the action is allowed (exit 0).

    A Stop hook leaves a `stop-inflight` mark while it runs. If Claude Code kills it at its timeout
    the mark stays, and the driver reports an error instead of resuming into the same hang. Before
    that, the hook's own alarm (5 s under the timeout) turns a hang into a recorded error."""
    out = None
    hc = hook_ctx()
    mark = os.path.join(hc[1], 'stop-inflight') if (hc and event == 'Stop') else None
    if timeout_s and timeout_s > 6:
        def on_alarm(*_):
            raise HookTimeout('%s hook ran past %ss (its own alarm)' % (event, timeout_s - 5))
        signal.signal(signal.SIGALRM, on_alarm)
        signal.alarm(timeout_s - 5)
    try:
        if mark:
            open(mark, 'w').write(str(os.getpid()))
        out = hook_main(event)
        if mark:
            os.unlink(mark)
    except BaseException as e:  # noqa: BLE001 - failing open is the point
        if hc:
            try:
                with open(os.path.join(hc[1], 'hook-errors'), 'a') as f:
                    f.write('%s %s: %r\n' % (time.strftime('%H:%M:%S'), event, e))
                append_event(hc[1], 'hook_error', hook=event, error=repr(e))
                if mark and os.path.exists(mark):
                    os.unlink(mark)
            except Exception:  # noqa: BLE001
                pass
        out = None
    signal.alarm(0)
    if out:
        sys.stdout.write(json.dumps(out))
    return 0


# ---------------------------------------------------------------- driver

def settings_for(run_dir, timeout):
    # The wrapper keeps every exit at 0 (exit 2 would mean "block") and marks a crash for the driver.
    cmd = lambda ev, t: ('python3 -I %s hook %s %d 2>>%s || echo "%s crashed rc=$?" >> %s; exit 0' % (
        shlex.quote(os.path.join(HERE, 'harness.py')), ev, t, shlex.quote(os.path.join(run_dir, 'hook-stderr.log')),
        ev, shlex.quote(os.path.join(run_dir, 'hook-errors'))))
    h = lambda ev, t=30: [{'hooks': [{'type': 'command', 'command': cmd(ev, t), 'timeout': t}]}]
    return {'hooks': {'Stop': h('Stop', timeout), 'PreToolUse': h('PreToolUse'),
                      'SessionStart': h('SessionStart'), 'SubagentStop': h('SubagentStop')}}


PREAMBLE = (
    'You are driven by a stage harness. Each stage gives you an instruction. Do that stage\'s work, '
    'then end your turn: the harness checks it and either gives you the next stage or tells you what failed. '
    'Write files only where the stage allows. Never edit harness files (state.json, events.jsonl).')
BLOCKED_HINT = (' If you truly cannot proceed, write one line "blocked: <why>" to {status_file} '
                'and end your turn.')


def run(recipe_path, model, run_dir=None, resumes=None, extra_env=None):
    recipe_path = os.path.abspath(recipe_path)
    recipe = load_recipe(recipe_path)
    probs = recipe_problems(recipe)
    if probs:
        print('HARNESS error recipe: ' + '; '.join(probs))
        return 1
    lim = recipe['limits']
    sid = str(uuid.uuid4())
    run_dir = os.path.abspath(run_dir or os.path.join(HERE, 'runs', sid))
    os.makedirs(os.path.join(run_dir, 'work'), exist_ok=True)
    sp = os.path.join(run_dir, 'state.json')
    ctx = ctx_for(run_dir)

    with Locked(run_dir):
        old = read_json(sp)
        if old:
            if old.get('status') not in TERMINAL and heartbeat_age(run_dir) < lim['heartbeat_stale_s'] \
                    and pid_alive(old.get('driver_pid')):
                print('HARNESS error run dir %s is in use by a live run' % run_dir)
                return 1
            stamp = int(now())
            for f in ('state.json', 'agent_status', 'hook-errors', 'stop-inflight'):
                if os.path.exists(os.path.join(run_dir, f)):
                    os.replace(os.path.join(run_dir, f), os.path.join(run_dir, '%s.stale-%d' % (f, stamp)))
            append_event(run_dir, 'stale_state_archived', old_session=old.get('session_id'),
                         old_status=old.get('status'))
        st = {'session_id': sid, 'recipe': recipe_path, 'state': None, 'status': 'running', 'reason': None,
              'attempts': {}, 'rounds': {}, 'malformed': {}, 'consecutive_blocks': 0, 'blocks': 0,
              'idle_stops': 0, 'tool_calls': 0, 'tool_calls_at_last_stop': 0, 'resumes': 0,
              'driver_pid': os.getpid(), 'child_pid': None, 'created': now()}
        write_heartbeat(run_dir)
        enter_state(st, recipe, recipe['start'], run_dir, ctx)
        write_json_atomic(sp, st)
    settings = os.path.join(run_dir, 'settings.json')
    write_json_atomic(settings, settings_for(run_dir, lim['hook_timeout_s']))
    append_event(run_dir, 'run_start', session=sid, recipe=recipe_path, model=model)

    stop_hb = threading.Event()

    def beat():
        while not stop_hb.wait(5):
            write_heartbeat(run_dir)
    threading.Thread(target=beat, daemon=True).start()

    env = dict(os.environ, HARNESS_STATE=sp, HARNESS_RECIPE=recipe_path)
    env.update(extra_env or {})
    tools = recipe.get('tools', DEFAULT_TOOLS)
    base = ['claude', '-p', '--model', model, '--settings', settings, '--setting-sources', '',
            '--strict-mcp-config', '--tools', ','.join(tools), '--allowedTools', ','.join(tools),
            '--permission-prompts', 'none', '--max-turns', str(lim['max_turns']),
            '--max-budget-usd', str(lim['max_budget_usd']), '--output-format', 'json',
            '--add-dir', run_dir]
    if recipe.get('effort'):  # the recipe's reasoning effort for the session (low … max)
        base += ['--effort', recipe['effort']]
    max_resumes = lim['max_resumes'] if resumes is None else resumes
    cwd = subst(recipe.get('cwd', '{repo}'), ctx)
    attempt = 0
    first = True
    cost = 0.0
    t0 = now()
    while True:
        st = read_json(sp)
        if first:
            prompt = instruction(recipe, st['state'], ctx)
            args = base + ['--session-id', sid, '--append-system-prompt', subst(PREAMBLE + (BLOCKED_HINT if recipe.get('allow_blocked', True) else ''), ctx), prompt]
        else:
            prompt = ('[harness] The session was interrupted and has been resumed. Current stage: %s.\n%s'
                      % (st['state'], st.get('last_reason') or instruction(recipe, st['state'], ctx)))
            args = base + ['--resume', sid, prompt]
        out_path = os.path.join(run_dir, 'claude-%d.json' % attempt)
        with open(out_path, 'w') as out, open(os.path.join(run_dir, 'claude-%d.err' % attempt), 'w') as err:
            p = subprocess.Popen(args, cwd=cwd, env=env, stdout=out, stderr=err, start_new_session=True)
            with Locked(run_dir):
                s2 = read_json(sp)
                s2['child_pid'] = p.pid
                write_json_atomic(sp, s2)
            append_event(run_dir, 'child_start', pid=p.pid, attempt=attempt, resume=not first)
            try:
                rc = p.wait(timeout=lim['wall_s'])
            except subprocess.TimeoutExpired:
                os.killpg(p.pid, signal.SIGKILL)
                rc = p.wait()
                append_event(run_dir, 'child_wall_timeout', pid=p.pid)
        res = read_json(out_path) or {}
        cost += float(res.get('total_cost_usd') or 0)
        append_event(run_dir, 'child_exit', rc=rc, terminal_reason=res.get('terminal_reason'),
                     subtype=res.get('subtype'), cost=res.get('total_cost_usd'))
        first = False
        attempt += 1
        with Locked(run_dir):
            st = read_json(sp)
            errs = ''
            if os.path.exists(os.path.join(run_dir, 'hook-errors')):
                errs = open(os.path.join(run_dir, 'hook-errors')).read().strip()
            hooks_ran = any(json.loads(l).get('event') in ('stop', 'session_start', 'block', 'deny')
                            for l in open(os.path.join(run_dir, 'events.jsonl')) if l.strip())
            if errs:
                st['status'], st['reason'] = 'error', 'hook failed: ' + errs.splitlines()[-1]
            elif os.path.exists(os.path.join(run_dir, 'stop-inflight')) and (rc < 0 or rc >= 128):
                # claude itself was killed while its Stop hook ran: the hook died with it; checks rerun on resume
                os.unlink(os.path.join(run_dir, 'stop-inflight'))
                append_event(run_dir, 'stop_hook_interrupted', rc=rc)
                if attempt > max_resumes:
                    st['status'], st['reason'] = 'stuck', 'claude killed %d times' % attempt
                else:
                    st['resumes'] = attempt
                    append_event(run_dir, 'resume', n=attempt, rc=rc)
            elif os.path.exists(os.path.join(run_dir, 'stop-inflight')):
                st['status'], st['reason'] = 'error', 'Stop hook did not finish (killed at its timeout)'
            elif not hooks_ran:
                st['status'], st['reason'] = 'error', 'no harness hook ever ran in the session'
            elif st['status'] not in TERMINAL:
                if attempt > max_resumes:
                    st['status'] = 'stuck'
                    st['reason'] = 'claude exited %d times with the recipe unfinished (last: %s)' % (
                        attempt, res.get('terminal_reason') or 'rc=%s' % rc)
                else:
                    st['resumes'] = attempt
                    append_event(run_dir, 'resume', n=attempt, rc=rc)
            write_json_atomic(sp, st)
        if st['status'] in TERMINAL:
            break
    stop_hb.set()
    append_event(run_dir, 'run_end', status=st['status'], reason=st.get('reason'), cost=round(cost, 4))
    print('HARNESS %s state=%s resumes=%s cost=$%.3f time=%ds reason=%s run=%s' % (
        st['status'], st['state'], st.get('resumes', 0), cost, now() - t0, st.get('reason'), run_dir))
    return EXIT[st['status']]


def write_heartbeat(run_dir):
    tmp = os.path.join(run_dir, 'heartbeat.tmp')
    with open(tmp, 'w') as f:
        f.write(str(now()))
    os.replace(tmp, os.path.join(run_dir, 'heartbeat'))


def pid_alive(pid):
    try:
        os.kill(int(pid), 0)
        return True
    except (TypeError, ValueError, OSError):
        return False


def main(argv):
    if len(argv) >= 2 and argv[0] == 'hook':
        return hook_entry(argv[1], int(argv[2]) if len(argv) > 2 and argv[2].isdigit() else None)
    if len(argv) >= 2 and argv[0] == 'check-recipe':
        p = recipe_problems(load_recipe(argv[1]))
        print('\n'.join(p) or 'ok')
        return 1 if p else 0
    if len(argv) >= 2 and argv[0] == 'run':
        model, run_dir, resumes = 'haiku', None, None
        rest = argv[2:]
        while rest:
            k = rest.pop(0)
            if k == '--model':
                model = rest.pop(0)
            elif k == '--run-dir':
                run_dir = rest.pop(0)
            elif k == '--resumes':
                resumes = int(rest.pop(0))
            else:
                print('HARNESS error unknown option %s' % k)
                return 1
        try:
            return run(argv[1], model, run_dir, resumes)
        except Exception as e:  # noqa: BLE001
            print('HARNESS error driver crashed: %r' % e)
            return 1
    print(__doc__)
    return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
