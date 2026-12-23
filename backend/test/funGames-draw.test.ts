import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRAW_COLORS, DRAW_MAX_STROKES, DRAW_WORDS, drawLevelFor, drawRules, levelOfWord, type DrawState } from '../../shared/fun/draw';
import type { Random } from '../../shared/fun/types';

// Ζωγραφιές: the rules
const seeded = (seed: number): Random => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const kids = [{ id: 'a', grade: 5 }, { id: 'b', grade: 3 }];
const stroke = (n: number) => ({ t: 'stroke', n, color: 1, size: 0, pts: [10, 10, 200, 300] });
const play = (s: DrawState, who: string, m: unknown, r = seeded(9)) => {
  const next = drawRules.move(s, who, m, r);
  assert.ok(next, JSON.stringify(m));
  return next;
};
const choose = (s: DrawState, i = 0) => play(s, s.drawer, { t: 'choose', word: s.choices[i] });

test('the word lists: three levels, no word twice, six groups at least', () => {
  const all = DRAW_WORDS.flat(2);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length >= 170);
  for (const gs of DRAW_WORDS) { assert.ok(gs.length >= 6); for (const g of gs) assert.ok(g.length >= 4); }
});

test('start: 2 kids draw twice each, the first draws, three words from her level', () => {
  const s = drawRules.start(kids, 2, seeded(1));
  assert.equal(s.rounds, 4);
  assert.equal(s.drawer, 'a');
  assert.equal(s.choices.length, 3);
  for (const w of s.choices) assert.equal(levelOfWord(w), 2);
  assert.equal(drawLevelFor(3, 2), 1);
  assert.equal(drawLevelFor(3, 1), 1);
  assert.equal(drawLevelFor(5, 3), 3);
  assert.doesNotThrow(() => JSON.stringify(s));
  assert.ok(!JSON.stringify(s).includes('undefined'));
});

test('choose: only the drawer, only one of the three; six options with the word, from other groups', () => {
  const s = drawRules.start(kids, 1, seeded(2));
  assert.equal(drawRules.move(s, 'b', { t: 'choose', word: s.choices[0] }, seeded(1)), null);
  assert.equal(drawRules.move(s, 'a', { t: 'choose', word: 'ζώο' }, seeded(1)), null);
  const c = choose(s, 1);
  assert.equal(c.phase, 'draw');
  assert.equal(c.word, s.choices[1]);
  assert.equal(c.options.length, 6);
  assert.ok(c.options.includes(c.word));
  assert.equal(new Set(c.options).size, 6);
  const groups = c.options.map(w => DRAW_WORDS[0].findIndex(g => g.includes(w)));
  assert.equal(new Set(groups).size, 6);
  assert.equal(drawRules.move(c, 'a', { t: 'choose', word: c.word }, seeded(1)), null);
  assert.equal(s.phase, 'choose', 'the old state is untouched');
});

test('stroke: validated, numbered, a repeat is null', () => {
  const d = choose(drawRules.start(kids, 1, seeded(3)));
  const one = play(d, 'a', stroke(0));
  assert.equal(one.strokes.length, 1);
  assert.equal(one.seq, 1);
  assert.equal(drawRules.move(one, 'a', stroke(0), seeded(1)), null);
  assert.equal(drawRules.move(one, 'b', stroke(1), seeded(1)), null);
  const bad = [
    { ...stroke(1), color: DRAW_COLORS }, { ...stroke(1), color: 1.5 }, { ...stroke(1), size: 2 }, { ...stroke(1), pts: [1] },
    { ...stroke(1), pts: [] }, { ...stroke(1), pts: [1, 2, 3] }, { ...stroke(1), pts: [1, 2, 1001, 3] }, { ...stroke(1), pts: [1, 751] },
    { ...stroke(1), pts: [1, -2] }, { ...stroke(1), pts: [1.5, 2] }, { ...stroke(1), pts: ['1', 2] }, { ...stroke(1), pts: new Array(242).fill(5) },
    { ...stroke(1), pts: 'x' }, null, 5, 'stroke', [], { t: 'stroke' }, { t: 'nope' }, {},
  ];
  for (const m of bad) assert.equal(drawRules.move(one, 'a', m, seeded(1)), null, JSON.stringify(m));
  assert.ok(drawRules.move(one, 'a', { ...stroke(1), pts: new Array(240).fill(5) }, seeded(1)));
  let s = d;
  for (let i = 0; i < DRAW_MAX_STROKES; i++) s = play(s, 'a', stroke(i));
  assert.equal(drawRules.move(s, 'a', stroke(DRAW_MAX_STROKES), seeded(1)), null);
});

test('undo and clear: numbered too, nothing to take back is null', () => {
  const d = choose(drawRules.start(kids, 1, seeded(4)));
  assert.equal(drawRules.move(d, 'a', { t: 'undo', n: 0 }, seeded(1)), null);
  assert.equal(drawRules.move(d, 'a', { t: 'clear', n: 0 }, seeded(1)), null);
  const two = play(play(d, 'a', stroke(0)), 'a', stroke(1));
  const undone = play(two, 'a', { t: 'undo', n: 2 });
  assert.equal(undone.strokes.length, 1);
  assert.equal(drawRules.move(undone, 'a', { t: 'undo', n: 2 }, seeded(1)), null);
  const cleared = play(undone, 'a', { t: 'clear', n: 3 });
  assert.equal(cleared.strokes.length, 0);
  assert.equal(cleared.seq, 4);
  assert.equal(drawRules.move(two, 'b', { t: 'undo', n: 2 }, seeded(1)), null);
});

test('guess: a right one ends the round and counts; a wrong one is crossed out; 3 wrong end it', () => {
  const d = choose(drawRules.start(kids, 1, seeded(5)));
  assert.equal(drawRules.move(d, 'a', { t: 'guess', word: d.word }, seeded(1)), null, 'the drawer cannot guess');
  assert.equal(drawRules.move(d, 'b', { t: 'guess', word: 'ΔΕΝ' }, seeded(1)), null);
  const won = play(d, 'b', { t: 'guess', word: d.word });
  assert.equal(won.phase, 'shown');
  assert.equal(won.found, 1);
  assert.equal(won.solvedBy, 'b');
  assert.equal(drawRules.move(won, 'b', { t: 'guess', word: d.word }, seeded(1)), null);
  const [x, y, z] = d.options.filter(w => w !== d.word);
  const one = play(d, 'b', { t: 'guess', word: x });
  assert.deepEqual(one.wrong, [x]);
  assert.equal(drawRules.move(one, 'b', { t: 'guess', word: x }, seeded(1)), null);
  const three = play(play(one, 'b', { t: 'guess', word: y }), 'b', { t: 'guess', word: z });
  assert.equal(three.phase, 'shown');
  assert.equal(three.found, 0);
  assert.equal(three.solvedBy, '');
});

test('ready: only the drawer, once', () => {
  const d = choose(drawRules.start(kids, 1, seeded(6)));
  assert.equal(drawRules.move(d, 'b', { t: 'ready' }, seeded(1)), null);
  const r = play(d, 'a', { t: 'ready' });
  assert.equal(r.ready, true);
  assert.equal(drawRules.move(r, 'a', { t: 'ready' }, seeded(1)), null);
});

test('a whole game: 4 rounds, the drawers alternate, no word twice, it ends after the last round', () => {
  let s = drawRules.start(kids, 3, seeded(7));
  const r = seeded(8);
  const drawers: string[] = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(drawRules.over(s), false);
    drawers.push(s.drawer);
    s = play(s, s.drawer, { t: 'choose', word: s.choices[0] }, r);
    s = play(s, s.drawer, stroke(0), r);
    const guesser = s.order.find(id => id !== s.drawer)!;
    s = play(s, guesser, { t: 'guess', word: s.word }, r);
    assert.equal(s.phase, 'shown');
    assert.equal(drawRules.move(s, guesser, { t: 'next', round: s.round + 1 }, r), null);
    if (i < 3) {
      const nextS = play(s, guesser, { t: 'next', round: s.round }, r);
      assert.equal(drawRules.move(nextS, guesser, { t: 'next', round: s.round }, r), null, 'a repeated next');
      assert.deepEqual([nextS.strokes.length, nextS.wrong.length, nextS.seq, nextS.ready, nextS.word], [0, 0, 0, false, '']);
      s = nextS;
    }
  }
  assert.deepEqual(drawers, ['a', 'b', 'a', 'b']);
  assert.equal(s.found, 4);
  assert.equal(new Set(s.used).size, 4);
  assert.equal(drawRules.over(s), true);
  assert.equal(drawRules.move(s, 'a', { t: 'next', round: 3 }, r), null);
});

test('the grade-3 kid gets words one level easier', () => {
  let s = drawRules.start(kids, 3, seeded(10));
  for (const w of s.choices) assert.equal(levelOfWord(w), 3);
  s = choose(s);
  s = play(s, 'b', { t: 'guess', word: s.word });
  s = play(s, 'b', { t: 'next', round: 0 });
  assert.equal(s.drawer, 'b');
  for (const w of s.choices) assert.equal(levelOfWord(w), 2);
});

test('six kids, 12 rounds, many seeds: always enough words', () => {
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({ id, grade: i % 2 ? 3 : 5 }));
  for (let seed = 1; seed < 30; seed++) {
    const r = seeded(seed);
    let s = drawRules.start(six, (seed % 3 + 1) as 1 | 2 | 3, r);
    while (!drawRules.over(s)) {
      assert.equal(s.choices.length, 3);
      s = play(s, s.drawer, { t: 'choose', word: s.choices[0] }, r);
      assert.equal(s.options.length, 6);
      s = play(s, s.order.find(i => i !== s.drawer)!, { t: 'guess', word: s.word }, r);
      if (!drawRules.over(s)) s = play(s, 'a', { t: 'next', round: s.round }, r);
    }
    assert.equal(new Set(s.used).size, 12);
  }
});

test('the state stays small and plain JSON, never mutated by a move', () => {
  const d = choose(drawRules.start(kids, 1, seeded(11)));
  const before = JSON.stringify(d);
  drawRules.move(d, 'a', stroke(0), seeded(1));
  drawRules.move(d, 'b', { t: 'guess', word: d.options[0] }, seeded(1));
  assert.equal(JSON.stringify(d), before);
  let s = d;
  for (let i = 0; i < 60; i++) s = play(s, 'a', { ...stroke(i), pts: new Array(240).fill(500) });
  assert.ok(JSON.stringify(s).length < 90_000);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});
