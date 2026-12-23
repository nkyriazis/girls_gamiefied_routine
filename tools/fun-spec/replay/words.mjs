import assert from 'node:assert/strict';
import { rulesModule, int, ints, kidIds } from '../lib.mjs';

const { wordsRules, WORD_PUZZLES, WORDS_GOAL, wordKey, wordFor } = await rulesModule('words');
const PUZZLE = WORD_PUZZLES.findIndex((p) => p.words.length === 16 && p.base === 'παραμύθι');
assert.ok(PUZZLE >= 0, 'the puzzle «παραμύθι» (16 words) is gone: pick another of 16 words');
const words = WORD_PUZZLES[PUZZLE].words;
const idx = (w) => words.indexOf(w);
const stateOf = (s) => ({
  puzzle: PUZZLE, letters: wordKey(WORD_PUZZLES[PUZZLE].base).split('').reverse().join(''),
  found: ints(s.found).map((i, k) => ({ w: words[i], by: `k${int(s.by[k])}` })), goal: int(s.goal), reached: s.reached,
  hint: int(s.hint) < 0 ? null : { start: wordKey(words[int(s.hint)]).slice(0, 2), len: wordKey(words[int(s.hint)]).length, key: wordKey(words[int(s.hint)]) }, over: s.over,
});
const proj = (s) => ({ found: s.found.map((f) => idx(f.w)), by: s.found.map((f) => Number(f.by.slice(1))), goal: s.goal, reached: s.reached, hint: s.hint ? words.findIndex((w) => wordKey(w) === s.hint.key) : -1, over: s.over });
const specProj = (s) => ({ found: ints(s.found), by: ints(s.by), goal: int(s.goal), reached: s.reached, hint: int(s.hint), over: s.over });
// the same word typed another way: its dictionary spelling, or capitals without accents
const typed = (i) => (i % 2 ? wordKey(words[i]) : words[i]);

export default {
  rules: wordsRules,
  first: (s) => ({ state: stateOf(s), players: kidIds(int(s.players)) }),
  decode: (s) => specProj(s),
  canon: proj,
  event: (s, _p, st) => {
    const m = s.lastMove, v = m.value;
    if (m.tag === 'Again') return { again: true };
    const user = `k${int(v.user)}`;
    if (m.tag === 'Word') { const w = int(v.w); return { user, move: { type: 'word', letters: w >= 0 && w < 16 ? typed(w) : w < 0 ? 'ΞΞΞΞ' : 'ΩΩΩ' } }; }
    if (m.tag === 'Finish') return { user, move: { type: 'finish' } };
    const left = words.filter((w) => !st.found.some((f) => f.w === w));
    const pos = left.indexOf(words[int(v.pick)]);
    return { user, move: { type: 'hint' }, random: () => (Math.max(pos, 0) + 0.5) / Math.max(left.length, 1) };
  },
  afterAgain: (s, _state, players) => ({ state: stateOf(s), players }),
  check(s) {
    assert.equal(new Set(s.found.map((f) => f.w)).size, s.found.length, 'a word twice');
    if (s.hint) { assert.equal(s.hint.start, s.hint.key.slice(0, 2)); assert.equal(s.hint.len, s.hint.key.length); assert.ok(!s.found.some((f) => wordKey(f.w) === s.hint.key)); }
    assert.ok(!s.over || s.found.length === words.length || s.reached, 'over before the goal');
  },
  stat: (st, state, ev, s) => {
    if (!s.moved) return;
    st[s.lastMove.tag] = (st[s.lastMove.tag] ?? 0) + 1;
    if (state.over) st.over = (st.over ?? 0) + 1;
    if (state.over && state.found.length === words.length) st.all = (st.all ?? 0) + 1;
    if (state.over && state.found.length < words.length) st.finished = (st.finished ?? 0) + 1;
  },
  needs: (st, { applied, rejected, again }) => [applied < 500 && 'fewer than 500 moves played', rejected < 100 && 'fewer than 100 refusals', !(st.Hint > 0) && 'no hint', !(st.Finish > 0) && 'no «Τέλος»', !(st.all > 0) && 'no game with every word found', !(again > 0) && 'no «again»'].filter(Boolean),
  // the hand-written puzzles against an independent reading of the design, and `start`
  startChecks() {
    const findings = [];
    const norm = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/ς/g, 'Σ').replace(/Σ/g, 'Σ');
    const counts = (t) => { const m = new Map(); for (const c of t) m.set(c, (m.get(c) ?? 0) + 1); return m; };
    const perLevel = { 1: 0, 2: 0, 3: 0 };
    WORD_PUZZLES.forEach((p, i) => {
      perLevel[p.level]++;
      const base = counts(norm(p.base));
      const keys = p.words.map(norm);
      if (norm(p.base).length !== 6 + p.level) findings.push(`puzzle ${i} ${p.base}: ${norm(p.base).length} letters on level ${p.level}`);
      if (!keys.includes(norm(p.base))) findings.push(`puzzle ${i} ${p.base}: the base is not in its own list`);
      if (p.words.length < 15 || p.words.length > 35) findings.push(`puzzle ${i} ${p.base}: ${p.words.length} words (15 to 35)`);
      for (const [k, w] of keys.entries()) {
        for (const [c, n] of counts(w)) if ((base.get(c) ?? 0) < n) findings.push(`puzzle ${i} ${p.base}: «${p.words[k]}» can't be made from the letters`);
        if (w.length < 3) findings.push(`puzzle ${i} ${p.base}: «${p.words[k]}» has under 3 letters: it can never be typed`);
        if (!/^[Α-Ω]+$/.test(w)) findings.push(`puzzle ${i} ${p.base}: «${p.words[k]}» has a letter that isn't Greek`);
        if (keys.indexOf(w) !== k) findings.push(`puzzle ${i} ${p.base}: «${p.words[k]}» and «${p.words[keys.indexOf(w)]}» are one word when typed (the second can never be found, so «all found» never comes)`);
        if (wordKey(p.words[k]) !== w) findings.push(`puzzle ${i}: wordKey disagrees on «${p.words[k]}»`);
      }
      if (new Set(p.words).size !== p.words.length) findings.push(`puzzle ${i} ${p.base}: a word listed twice`);
      for (const [lvl, goal] of Object.entries(WORDS_GOAL)) if (Number(lvl) === p.level && goal >= p.words.length) findings.push(`puzzle ${i}: goal ${goal} is not under its ${p.words.length} words`);
    });
    for (const l of [1, 2, 3]) if (perLevel[l] < 8) findings.push(`level ${l}: ${perLevel[l]} puzzles (8 each)`);
    let n = 5; const rnd = () => ((n = (n * 48271) % 2147483647) / 2147483647) % 1;
    for (let level = 1; level <= 3; level++) for (let seed = 0; seed < 300; seed++) {
      const s = wordsRules.start(kidIds(1 + (seed % 6)).map((id) => ({ id })), level, rnd);
      assert.equal(WORD_PUZZLES[s.puzzle].level, level);
      assert.deepEqual([...s.letters].sort(), [...norm(WORD_PUZZLES[s.puzzle].base)].sort(), 'letters are the base\'s');
      assert.equal(s.goal, WORDS_GOAL[level]); assert.deepEqual(s.found, []); assert.equal(s.reached, false); assert.equal(s.over, false); assert.equal(s.hint, null);
      assert.notEqual(s.letters, norm(WORD_PUZZLES[s.puzzle].base), 'the letters show the base word itself');
    }
    // every puzzle can be played to its end through the rules, every word typed both ways
    for (const [i, p] of WORD_PUZZLES.entries()) {
      let s = { puzzle: i, letters: 'X', found: [], goal: WORDS_GOAL[p.level], reached: false, hint: null, over: false };
      for (const [k, w] of p.words.entries()) {
        const next = wordsRules.move(s, 'k0', { type: 'word', letters: k % 2 ? norm(w) : w }, rnd);
        if (!next) { findings.push(`puzzle ${i} ${p.base}: «${w}» is refused`); break; }
        s = next;
      }
      if (!s.over) findings.push(`puzzle ${i} ${p.base}: every word found and the game is not over`);
    }
    return [...new Set(findings)];
  },
};
