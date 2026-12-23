import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORD_PUZZLES, WORDS_GOAL, wordKey, wordsRules, type WordsState } from '../../shared/fun/words';

const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const players = [{ id: 'u1' }, { id: 'u2' }];
const counts = (s: string) => { const m: Record<string, number> = {}; for (const c of s) m[c] = (m[c] ?? 0) + 1; return m; };

test('there are 24+ puzzles, 8+ a level, bases of 7, 8, 9 letters, 15 to 35 words', () => {
  for (const level of [1, 2, 3] as const) {
    const of = WORD_PUZZLES.filter(p => p.level === level);
    assert.ok(of.length >= 8, `level ${level}: ${of.length}`);
    for (const p of of) {
      assert.equal(wordKey(p.base).length, level + 6, p.base);
      assert.ok(p.words.length >= 15 && p.words.length <= 35, `${p.base}: ${p.words.length}`);
    }
  }
});

test('every word is made from its base, with no duplicate and the base in the list', () => {
  for (const p of WORD_PUZZLES) {
    const have = counts(wordKey(p.base));
    const keys = p.words.map(wordKey);
    assert.equal(new Set(keys).size, keys.length, `${p.base}: duplicate (${keys.filter((k, i) => keys.indexOf(k) !== i)})`);
    assert.ok(keys.includes(wordKey(p.base)), `${p.base}: base missing`);
    for (const w of p.words) {
      assert.ok(wordKey(w).length >= 3, `${p.base}: ${w} is short`);
      for (const [c, n] of Object.entries(counts(wordKey(w)))) assert.ok((have[c] ?? 0) >= n, `${p.base}: ${w} needs more ${c}`);
    }
  }
});

test('wordKey drops accents and reads the final sigma as sigma', () => {
  assert.equal(wordKey('κόσμος'), 'ΚΟΣΜΟΣ');
  assert.equal(wordKey('φαΐ'), 'ΦΑΙ');
});

test('a start has the base letters shuffled, the goal of the level and no word found', () => {
  for (const level of [1, 2, 3] as const) {
    const s = wordsRules.start(players, level, seeded(level));
    const base = wordKey(WORD_PUZZLES[s.puzzle].base);
    assert.equal(WORD_PUZZLES[s.puzzle].level, level);
    assert.deepEqual(counts(s.letters), counts(base));
    assert.notEqual(s.letters, base);
    assert.equal(s.goal, WORDS_GOAL[level]);
    assert.deepEqual(s.found, []);
    assert.equal(wordsRules.over(s), false);
    assert.equal(JSON.stringify(s), JSON.stringify(JSON.parse(JSON.stringify(s))));
  }
});

const level1 = () => wordsRules.start(players, 1, seeded(7));
const wordsOf = (s: WordsState) => WORD_PUZZLES[s.puzzle].words;

test('a word is found once, typed with or without accents, and a second try is null', () => {
  const s = level1();
  const w = wordsOf(s)[1];
  const t = wordsRules.move(s, 'u1', { type: 'word', letters: wordKey(w) }, seeded(1));
  assert.ok(t);
  assert.deepEqual(t.found, [{ w, by: 'u1' }]);
  assert.deepEqual(s.found, []);
  assert.equal(wordsRules.move(t, 'u2', { type: 'word', letters: w }, seeded(1)), null);
});

test('a word that is not on the list, a short or odd one is null', () => {
  const s = level1();
  for (const letters of ['ΖΖΖ', '', 'ΑΒ', 'abc', 'ΚΑΛΟΣ ΚΑΛΟΣ', 42, null, undefined, {}, 'Α'.repeat(40)]) {
    assert.equal(wordsRules.move(s, 'u1', { type: 'word', letters }, seeded(1)), null, String(letters));
  }
});

test('nonsense moves are null and never throw', () => {
  const s = level1();
  for (const m of [null, undefined, 3, 'word', [], {}, { type: 'x' }, { type: 'word' }, { type: 'finish' }]) {
    assert.equal(wordsRules.move(s, 'u1', m, seeded(1)), null);
  }
  assert.equal(wordsRules.move(s, 7 as unknown as string, { type: 'hint' }, seeded(1))?.hint, undefined);
});

test('reaching the goal marks it, finish then ends the game, and nothing moves after', () => {
  let s = level1();
  assert.equal(wordsRules.move(s, 'u1', { type: 'finish' }, seeded(1)), null);
  for (const w of wordsOf(s).slice(0, s.goal)) {
    assert.equal(s.reached, false);
    s = wordsRules.move(s, 'u1', { type: 'word', letters: w }, seeded(1)) as WordsState;
    assert.ok(s);
  }
  assert.equal(s.reached, true);
  assert.equal(wordsRules.over(s), false);
  const done = wordsRules.move(s, 'u2', { type: 'finish' }, seeded(1)) as WordsState;
  assert.equal(wordsRules.over(done), true);
  assert.equal(wordsRules.move(done, 'u1', { type: 'word', letters: wordsOf(s)[s.goal] }, seeded(1)), null);
  assert.equal(wordsRules.move(done, 'u1', { type: 'hint' }, seeded(1)), null);
});

test('finding every word ends the game by itself', () => {
  let s = level1();
  for (const w of wordsOf(s)) s = wordsRules.move(s, 'u2', { type: 'word', letters: w }, seeded(1)) as WordsState;
  assert.equal(wordsRules.over(s), true);
});

test('a hint shows two letters and the length of a word still to find, free, and goes when it is found', () => {
  const s = level1();
  const h = wordsRules.move(s, 'u1', { type: 'hint' }, seeded(3)) as WordsState;
  assert.ok(h.hint);
  const w = wordsOf(s).find(x => wordKey(x) === h.hint?.key) as string;
  assert.ok(w);
  assert.equal(h.hint.start, wordKey(w).slice(0, 2));
  assert.equal(h.hint.len, wordKey(w).length);
  assert.equal(wordsRules.move(h, 'u2', { type: 'hint' }, seeded(4)), null); // already showing one
  const f = wordsRules.move(h, 'u1', { type: 'word', letters: w }, seeded(1)) as WordsState;
  assert.equal(f.hint, null);
  const other = wordsOf(s).find(x => x !== w) as string;
  assert.equal((wordsRules.move(h, 'u1', { type: 'word', letters: other }, seeded(1)) as WordsState).hint?.key, h.hint.key);
});
