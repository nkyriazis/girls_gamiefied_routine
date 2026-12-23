import assert from 'node:assert/strict';
import { rulesModule, patchedRules, int, ints, kidIds } from '../lib.mjs';

const real = await rulesModule('echo');
const { echoRules } = await patchedRules('echo', 'export const ECHO_WIN = 20;', 'export const ECHO_WIN = 5;');
const KIND = { KRepeat: 'repeat', KWrong: 'wrong', KAdd: 'add' };
const stateOf = (s, order) => ({
  pads: int(s.pads), melody: ints(s.melody), order, turn: int(s.turn), phase: s.phase.tag === 'PAdd' ? 'add' : 'repeat', hearts: int(s.hearts),
  best: int(s.best), over: s.over, won: s.won, seq: int(s.seq),
  last: s.last.kind.tag === 'KNone' ? null : { by: `k${int(s.last.by)}`, kind: KIND[s.last.kind.tag], notes: ints(s.last.notes) },
});

export default {
  rules: echoRules,
  first: (s) => { const order = kidIds(int(s.players)); return { state: stateOf(s, order), players: order }; },
  decode: (s, order) => stateOf(s, order),
  canon: (s) => s,
  event: (s) => {
    const m = s.lastMove;
    if (m.tag === 'Again') return { again: true };
    const v = m.value;
    if (m.tag === 'Repeat') return { user: `k${int(v.user)}`, move: { type: 'repeat', notes: ints(v.notes), length: int(v.length) }, random: () => (int(v.rnd) + 0.5) / int(s.pads) };
    return { user: `k${int(v.user)}`, move: { type: 'add', note: int(v.note), length: int(v.length) } };
  },
  afterAgain: (s, _state, order) => ({ state: stateOf(s, order), players: order }),
  stat: (st, state, ev, s) => {
    if (!s.moved) return;
    const k = s.last.kind.tag; st[k] = (st[k] ?? 0) + 1;
    if (s.won) st.won = (st.won ?? 0) + 1;
    if (s.over && !s.won) st.lost = (st.lost ?? 0) + 1;
  },
  needs: (st, { applied, rejected, again }) => [applied < 500 && 'fewer than 500 moves played', rejected < 100 && 'fewer than 100 refusals', !(st.won > 0) && 'no game was won', !(st.lost > 0) && 'no game was lost', !(st.KWrong > 0) && 'no wrong attempt', !(st.KAdd > 0) && 'no add', !(again > 0) && 'no «again»'].filter(Boolean),
  // `start`, and the real winning length (20) played out alone and together, which the spec shrinks to 5
  startChecks() {
    const findings = [];
    for (const [level, pads] of [[1, 4], [2, 5], [3, 6]]) for (let n = 1; n <= 6; n++) for (const r of [0, 0.3, 0.999999]) {
      const players = kidIds(n).map((id) => ({ id }));
      const s = real.echoRules.start(players, level, () => r);
      assert.equal(s.pads, pads); assert.equal(s.melody.length, 1); assert.ok(s.melody[0] >= 0 && s.melody[0] < pads);
      assert.deepEqual(s.order, players.map((p) => p.id)); assert.equal(s.turn, 0); assert.equal(s.phase, 'repeat');
      assert.equal(s.hearts, real.ECHO_HEARTS); assert.equal(s.best, 0); assert.equal(s.over, false); assert.equal(s.won, false); assert.equal(s.seq, 0); assert.equal(s.last, null);
    }
    const rnd = (k) => () => (k + 0.5) / 4;
    // alone: repeat right 19 times -> melody 20 -> won, never earlier
    let s = real.echoRules.start([{ id: 'a' }], 1, rnd(1));
    for (let i = 1; i < real.ECHO_WIN; i++) {
      assert.equal(s.over, false, `over early at ${s.melody.length}`);
      s = real.echoRules.move(s, 'a', { type: 'repeat', notes: s.melody, length: s.melody.length }, rnd(i % 4));
      assert.ok(s);
    }
    assert.equal(s.melody.length, real.ECHO_WIN); assert.equal(s.won, true); assert.equal(s.over, true); assert.equal(s.best, real.ECHO_WIN);
    assert.equal(real.echoRules.move(s, 'a', { type: 'repeat', notes: s.melody, length: s.melody.length }, rnd(0)), null, 'a won game takes no move');
    // together: repeat then add, round the table, 20 notes
    s = real.echoRules.start([{ id: 'a' }, { id: 'b' }], 2, rnd(1));
    let turns = 0;
    while (!s.over && turns++ < 100) {
      const who = s.order[s.turn];
      s = real.echoRules.move(s, who, { type: 'repeat', notes: s.melody, length: s.melody.length }, rnd(0));
      assert.ok(s); assert.equal(s.phase, 'add');
      s = real.echoRules.move(s, who, { type: 'add', note: turns % 5, length: s.melody.length }, rnd(0));
      assert.ok(s);
    }
    assert.equal(s.melody.length, real.ECHO_WIN); assert.equal(s.won, true); assert.equal(turns, real.ECHO_WIN - 1);
    // three wrong attempts end it, never as a win; the hearts never go under 0
    s = real.echoRules.start([{ id: 'a' }, { id: 'b' }], 1, rnd(1));
    for (let i = 0; i < real.ECHO_HEARTS; i++) { assert.equal(s.over, false); s = real.echoRules.move(s, 'a', { type: 'repeat', notes: [(s.melody[0] + 1) % 4], length: 1 }, rnd(0)); assert.ok(s); }
    assert.equal(s.hearts, 0); assert.equal(s.over, true); assert.equal(s.won, false);
    assert.equal(real.echoRules.move(s, 'a', { type: 'repeat', notes: s.melody, length: 1 }, rnd(0)), null);
    return findings;
  },
};
