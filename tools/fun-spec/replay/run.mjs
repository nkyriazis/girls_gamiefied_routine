// Replays the simulator's traces of a spec on the real TypeScript rules (shared/fun/<kind>.ts) and compares the state after
// every step. A mismatch is a bug in the rules or in the spec: the report names the trace, the step and both states.
//   node replay/run.mjs <kind> [traces] [steps]
import { isDeepStrictEqual } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { generateTraces } from '../lib.mjs';

const [kind, nTraces = '150', nSteps = '60'] = process.argv.slice(2);
const game = (await import(`./${kind}.mjs`)).default;
const OUT = process.env.OUT ?? '/tmp/fun-spec-out';
const never = () => { throw new Error('the rules asked for a random number the trace did not give'); };

// What the wrapper (backend/src/funGames.ts moveFunGame) does before the rules see a move
const wrapped = (rules, players, state, user, move, random) =>
  !rules.over(state) && players.includes(user) ? rules.move(state, user, move, random) : null;

const findings = game.startChecks?.() ?? [];
for (const f of findings) console.error(`FINDING ${kind}: start: ${f}`);

const traces = generateTraces(kind, { traces: Number(nTraces), steps: Number(nSteps) });
let steps = 0, applied = 0, rejected = 0, again = 0, mismatches = 0;
const stats = {};
for (const [t, trace] of traces.entries()) {
  const sts = trace.states;
  let { state, players } = game.first(sts[0], t);
  game.check?.(state, null, 'first');
  for (let i = 1; i < sts.length; i++) {
    const ev = game.event(sts[i], sts[i - 1], state);
    const before = state;
    let got, expected, label;
    if (ev.again) {
      // «Πάλι!»: only a finished game starts over; the deal is new (the screens follow the same id), the order rotates
      again++;
      const ok = game.rules.over(state);
      if (ok !== sts[i].moved) { got = { restarted: ok }; expected = { restarted: sts[i].moved }; }
      else if (ok) { ({ state, players } = game.afterAgain(sts[i], state, players)); got = expected = 'again'; }
      else { got = expected = 'unchanged'; }
      label = 'again';
    } else {
      const next = wrapped(game.rules, players, state, ev.user, ev.move, ev.random ?? never);
      const moved = sts[i].moved;
      label = JSON.stringify({ user: ev.user, move: ev.move });
      if ((next !== null) !== moved) { got = next === null ? 'null (the rules refused it)' : 'a state'; expected = moved ? 'a state' : 'null'; }
      else if (next !== null) { got = game.canon(next); expected = game.decode(sts[i], players); state = next; }
      else { got = expected = 'null'; }
      moved ? applied++ : rejected++;
      // any accepted move sent again right after means nothing (two screens may send the same move), unless the design can't tell
      if (next !== null && !game.repeatOk?.(next, ev)) {
        const twice = wrapped(game.rules, players, next, ev.user, ev.move, ev.random ?? never);
        if (twice !== null) { got = 'the same move sent again was taken'; expected = 'null'; }
      }
    }
    if (!isDeepStrictEqual(got, expected) === false && typeof game.check === 'function') {
      try { game.check(state, before, ev.again ? 'again' : 'move'); } catch (e) {
        got = `the rules' own property failed: ${e.message}`; expected = 'holds';
      }
    }
    steps++;
    if (!isDeepStrictEqual(got, expected)) {
      mismatches++;
      mkdirSync(OUT, { recursive: true });
      const file = `${OUT}/${kind}-mismatch-${t}-${i}.json`;
      writeFileSync(file, JSON.stringify({ kind, trace: t, step: i, event: label, specBefore: sts[i - 1], specAfter: sts[i], rules: got, spec: expected }, null, 1));
      console.error(`MISMATCH ${kind} trace ${t} step ${i}: ${label}\n  rules: ${JSON.stringify(got)}\n  spec:  ${JSON.stringify(expected)}\n  (a bug in one of them; details in ${file})`);
      break;
    }
    game.stat?.(stats, state, ev, sts[i]);
  }
}
console.log(`${mismatches ? 'FAIL' : 'ok  '}  ${kind}: replayed ${traces.length} traces, ${steps} steps (${applied} moves played, ${rejected} refused, ${again} again), ${mismatches} mismatches; ${JSON.stringify(stats)}`);
const need = game.needs?.(stats, { applied, rejected, again }) ?? [];
for (const n of need) { console.error(`FAIL  ${kind}: vacuous replay: ${n}`); mismatches++; }
process.exit(mismatches || findings.length ? 1 : 0);
