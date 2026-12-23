import assert from 'node:assert/strict';
import { rulesModule, patchedRules, int, kidIds } from '../lib.mjs';

const real = await rulesModule('draw');
// the spec allows 3 strokes a round (60 in the app); everything else is the real number
const { drawRules, DRAW_WORDS, DRAW_OPTIONS, DRAW_CHOICES, DRAW_TRIES, DRAWS_EACH, drawLevelFor, levelOfWord } =
  await patchedRules('draw', 'export const DRAW_MAX_STROKES = 60;', 'export const DRAW_MAX_STROKES = 3;');
const PHASE = { Choose: 'choose', Drawing: 'draw', Shown: 'shown' };
const GRADES = [3, 5, 4];
const rng = (k) => { let n = k * 2654435761 % 2147483647 || 1; return () => ((n = (n * 48271) % 2147483647) / 2147483647) % 1; };
let random = rng(1), failed = 0;

const proj = (s) => ({
  phase: s.phase, round: s.round, rounds: s.rounds, drawer: s.order.indexOf(s.drawer), choices: s.choices.length, hasWord: s.word !== '',
  options: s.options.length, strokes: s.strokes.length, seq: s.seq, ready: s.ready, wrong: s.wrong.length, found: s.found,
  solvedBy: s.solvedBy === '' ? -1 : s.order.indexOf(s.solvedBy), used: s.used.length,
});
const specProj = (s) => ({
  phase: PHASE[s.phase.tag], round: int(s.round), rounds: 2 * int(s.players), drawer: int(s.drawer), choices: s.choices.length, hasWord: int(s.word) >= 0,
  options: s.options['#set'].length, strokes: int(s.strokes), seq: int(s.seq), ready: s.ready, wrong: s.wrong['#set'].length, found: int(s.found),
  solvedBy: int(s.solvedBy), used: s.used['#set'].length,
});
const groupOf = (w) => DRAW_WORDS.flat().findIndex((g) => g.includes(w));

export default {
  rules: drawRules,
  first: (s, t) => {
    random = rng(t + 1);
    failed = 0;
    const players = kidIds(int(s.players));
    const state = drawRules.start(players.map((id, i) => ({ id, grade: GRADES[i] })), 1, random);
    assert.deepEqual(proj(state), specProj(s), 'start vs the spec\'s first state');
    return { state, players };
  },
  decode: (s) => specProj(s),
  canon: proj,
  event: (s, _p, st) => {
    const m = s.lastMove, v = m.value;
    if (m.tag === 'Again') return { again: true };
    const user = `k${int(v.user)}`;
    const none = 'zzz-not-a-word';
    switch (m.tag) {
      case 'MChoose': return { user, move: { t: 'choose', word: st.choices[int(v.pick)] ?? none }, random };
      case 'MStroke': return { user, move: { t: 'stroke', n: int(v.n), color: v.ok ? 0 : 99, size: 0, pts: [10, 10, 20, 20] }, random };
      case 'MUndo': return { user, move: { t: 'undo', n: int(v.n) }, random };
      case 'MClear': return { user, move: { t: 'clear', n: int(v.n) }, random };
      case 'MReady': return { user, move: { t: 'ready' }, random };
      case 'MGuess': {
        const g = v.g.tag;
        const word = g === 'GRight' ? st.word : g === 'GWrong' ? (st.options.find((o) => o !== st.word && !st.wrong.includes(o)) ?? none) : g === 'GCrossed' ? (st.wrong[0] ?? none) : none;
        return { user, move: { t: 'guess', word }, random };
      }
      case 'MNext': return { user, move: { t: 'next', round: int(v.round) }, random };
      default: throw new Error(`unknown move ${m.tag}`);
    }
  },
  afterAgain: (s, state, players) => { random = rng(7); failed = 0; return { state: drawRules.start(players.map((id, i) => ({ id, grade: GRADES[i] })), 1, random), players }; },
  // what the abstract spec cannot say about the real words: the real tables and the real picks
  check(s, prev) {
    const level = (id) => drawLevelFor(GRADES[s.order.indexOf(id)], s.level);
    assert.equal(new Set(s.used).size, s.used.length, 'a word was picked twice');
    if (prev && prev.phase === 'draw' && s.phase === 'shown' && s.solvedBy === '') failed++;
    if (prev && prev.round > s.round) failed = 0;
    assert.equal(s.found + failed, s.round + (s.phase === 'shown' ? 1 : 0), 'found + failed rounds = rounds played');
    if (s.phase === 'choose') {
      assert.equal(s.choices.length, DRAW_CHOICES); assert.equal(new Set(s.choices).size, DRAW_CHOICES);
      for (const w of s.choices) { assert.ok(!s.used.includes(w), `choice ${w} already used`); assert.equal(levelOfWord(w), level(s.drawer), `choice ${w} not of the drawer's level`); }
      assert.equal(new Set(s.choices.map(groupOf)).size, DRAW_CHOICES, 'choices from different groups');
    } else {
      assert.equal(s.options.length, DRAW_OPTIONS); assert.equal(new Set(s.options).size, DRAW_OPTIONS); assert.ok(s.options.includes(s.word));
      assert.ok(s.used.includes(s.word));
      const lv = levelOfWord(s.word);
      for (const o of s.options) assert.equal(levelOfWord(o), lv, 'option of another level');
      assert.equal(new Set(s.options.map(groupOf)).size, DRAW_OPTIONS, 'two options from one group (easily confused)');
      for (const w of s.wrong) assert.ok(s.options.includes(w) && w !== s.word);
      assert.ok(s.wrong.length <= DRAW_TRIES);
    }
    assert.equal(s.drawer, s.order[s.round % s.order.length]);
    assert.ok(!s.solvedBy || s.solvedBy !== s.drawer, 'the drawer guessed');
    assert.equal(s.rounds, s.order.length * DRAWS_EACH);
  },
  stat: (st, state, ev, s) => {
    if (!s.moved) return;
    const t = s.lastMove.tag; st[t] = (st[t] ?? 0) + 1;
    if (state.phase === 'shown' && state.round >= state.rounds - 1) st.over = (st.over ?? 0) + 1;
    if (state.phase === 'shown' && state.solvedBy === '') st.failed = (st.failed ?? 0) + 1;
  },
  needs: (st, { applied, rejected, again }) => [applied < 500 && 'fewer than 500 moves played', rejected < 100 && 'fewer than 100 refusals', !(st.over > 0) && 'no game was finished', !(st.MStroke > 0) && 'no stroke', !(st.MUndo > 0) && 'no undo', !(st.MClear > 0) && 'no clear', !(st.failed > 0) && 'no failed round', !(again > 0) && 'no «again»'].filter(Boolean),
  // the real tables, and the stroke's shape rules (the spec's `ok` flag) against an independent reading of the design
  startChecks() {
    const findings = [];
    const words = real.DRAW_WORDS.flat(2);
    assert.equal(new Set(words).size, words.length, 'a word appears twice in the tables');
    real.DRAW_WORDS.forEach((groups, l) => { assert.ok(groups.length >= 6); for (const g of groups) assert.equal(g.length, 6); assert.ok(groups.length >= DRAW_OPTIONS, `level ${l + 1}: too few groups for ${DRAW_OPTIONS} options`); });
    // a full game of the most kids (6, 12 rounds) at every level and grade mix: choices are always there, no word twice
    for (let level = 1; level <= 3; level++) for (const n of [2, 3, 6]) for (let seed = 1; seed <= 30; seed++) {
      const r = rng(seed * 31 + level);
      const players = kidIds(n).map((id, i) => ({ id, grade: [3, 5, undefined, 4, 6, 3][i] }));
      let s = real.drawRules.start(players, level, r);
      for (let round = 0; round < s.rounds; round++) {
        assert.equal(s.choices.length, 3, `round ${round}: ${s.choices.length} choices`);
        s = real.drawRules.move(s, s.drawer, { t: 'choose', word: s.choices[0] }, r); assert.ok(s);
        const guesser = s.order.find((k) => k !== s.drawer);
        s = real.drawRules.move(s, guesser, { t: 'guess', word: s.word }, r); assert.ok(s);
        if (round < s.rounds - 1) { s = real.drawRules.move(s, guesser, { t: 'next', round: s.round }, r); assert.ok(s); }
      }
      assert.equal(real.drawRules.over(s), true); assert.equal(s.found, s.rounds); assert.equal(new Set(s.used).size, s.rounds);
    }
    // a stroke is taken exactly when it is well formed
    const base = real.drawRules.move(real.drawRules.start(kidIds(2).map((id) => ({ id })), 1, rng(3)), 'k0', { t: 'choose', word: 'σκύλος' }, rng(3))
      ?? (() => { const s0 = real.drawRules.start(kidIds(2).map((id) => ({ id })), 1, rng(3)); return real.drawRules.move(s0, 'k0', { t: 'choose', word: s0.choices[0] }, rng(3)); })();
    const r = rng(99);
    const pick = (a) => a[Math.floor(r() * a.length)];
    const wellFormed = (m) => Number.isInteger(m.color) && m.color >= 0 && m.color < 8 && Number.isInteger(m.size) && m.size >= 0 && m.size < 2
      && Array.isArray(m.pts) && m.pts.length >= 2 && m.pts.length % 2 === 0 && m.pts.length <= 240
      && m.pts.every((v, i) => Number.isInteger(v) && v >= 0 && v <= (i % 2 ? 750 : 1000));
    let accepted = 0, refused = 0;
    for (let i = 0; i < 4000; i++) {
      const len = pick([0, 1, 2, 2, 4, 4, 6, 100, 100, 240, 240, 241, 242, 'x']);
      const pts = typeof len === 'string' ? len : Array.from({ length: len }, (_, j) => pick(i % 3 ? [0, 1, 500, 250, j % 2 ? 750 : 1000, 33] : [0, 1, 500, j % 2 ? 750 : 1000, j % 2 ? 751 : 1001, -1, 2.5, '5', null, NaN]));
      const m = { t: 'stroke', n: base.seq, color: pick(i % 3 ? [0, 3, 7] : [0, 3, 7, 8, -1, 1.5, '1', null]), size: pick(i % 3 ? [0, 1] : [0, 1, 2, -1, null]), pts };
      const got = real.drawRules.move(base, 'k0', m, r);
      assert.equal(got !== null, wellFormed(m), `stroke ${JSON.stringify(m).slice(0, 200)}`);
      got ? accepted++ : refused++;
    }
    assert.ok(accepted > 20 && refused > 20);
    for (const bad of [null, 5, 'x', [], [1], {}, { t: 'nope' }, { t: 'stroke' }, { t: 'guess', word: 5 }, { t: 'choose', word: {} }]) assert.equal(real.drawRules.move(base, 'k0', bad, r), null);
    return findings;
  },
};
