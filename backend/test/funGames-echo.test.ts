import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ECHO_HEARTS, ECHO_PADS, ECHO_WIN, echoRules, type EchoState } from '../../shared/fun/echo';

// Ηχώ's rules, with a seeded random
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const kids = [{ id: 'a' }, { id: 'b' }];
const rep = (s: EchoState, notes: number[], seq = s.seq) => ({ type: 'repeat', notes, seq });
const R = seeded(7);

test('start: one note, 3 hearts, pads by level', () => {
  for (const level of [1, 2, 3] as const) {
    const s = echoRules.start(kids, level, seeded(level));
    assert.equal(s.pads, ECHO_PADS[level]);
    assert.equal(s.melody.length, 1);
    assert.ok(s.melody[0] >= 0 && s.melody[0] < s.pads);
    assert.equal(s.hearts, ECHO_HEARTS);
    assert.equal(echoRules.over(s), false);
    assert.equal(JSON.parse(JSON.stringify(s)).seq, 0);
  }
});

test('two kids: repeat, add, the next kid repeats it plus one', () => {
  const s0 = echoRules.start(kids, 1, seeded(3));
  assert.equal(echoRules.move(s0, 'b', rep(s0, s0.melody), R), null, 'not her turn');
  const s1 = echoRules.move(s0, 'a', rep(s0, s0.melody), R)!;
  assert.equal(s1.phase, 'add');
  assert.equal(s1.turn, 0);
  assert.equal(echoRules.move(s1, 'a', rep(s0, s0.melody), R), null, 'a repeat twice');
  const s2 = echoRules.move(s1, 'a', { type: 'add', note: 2, seq: s1.seq }, R)!;
  assert.deepEqual(s2.melody, [...s0.melody, 2]);
  assert.equal(s2.turn, 1);
  assert.equal(s2.phase, 'repeat');
  assert.equal(s2.best, 1);
  assert.equal(echoRules.move(s2, 'a', rep(s2, s2.melody), R), null);
  const s3 = echoRules.move(s2, 'b', rep(s2, s2.melody), R)!;
  assert.equal(s3.best, 2);
  const s4 = echoRules.move(s3, 'b', { type: 'add', note: 0, seq: s3.seq }, R)!;
  assert.equal(s4.turn, 0);
  assert.equal(s4.melody.length, 3);
});

test('alone: the server adds a note after a right repeat', () => {
  const s0 = echoRules.start([{ id: 'a' }], 2, seeded(5));
  const s1 = echoRules.move(s0, 'a', rep(s0, s0.melody), seeded(9))!;
  assert.equal(s1.melody.length, 2);
  assert.deepEqual(s1.melody[0], s0.melody[0]);
  assert.equal(s1.phase, 'repeat');
  assert.equal(s1.turn, 0);
  assert.ok(s1.melody[1] >= 0 && s1.melody[1] < s1.pads);
});

test('a wrong note costs a heart, the melody stays, the turn stays; no hearts: over', () => {
  let s = echoRules.start(kids, 1, seeded(3));
  s = echoRules.move(s, 'a', rep(s, s.melody), R)!;
  s = echoRules.move(s, 'a', { type: 'add', note: 1, seq: s.seq }, R)!;
  s = echoRules.move(s, 'b', rep(s, s.melody), R)!;
  s = echoRules.move(s, 'b', { type: 'add', note: 1, seq: s.seq }, R)!;
  assert.equal(s.turn, 0);
  const wrong = [(s.melody[0] + 1) % s.pads];
  for (let h = ECHO_HEARTS - 1; h >= 0; h--) {
    const t = echoRules.move(s, 'a', rep(s, wrong), R)!;
    assert.equal(t.hearts, h);
    assert.deepEqual(t.melody, s.melody);
    assert.equal(t.turn, 0);
    assert.equal(t.phase, 'repeat');
    assert.equal(t.last?.kind, 'wrong');
    assert.equal(t.over, h === 0);
    assert.equal(echoRules.over(t), h === 0);
    s = t;
  }
  assert.equal(s.best, 2);
  assert.equal(echoRules.move(s, 'a', rep(s, s.melody), R), null, 'over');
});

test('refuses what is not a move; never throws, never mutates', () => {
  const s = echoRules.start(kids, 1, seeded(3));
  const frozen = JSON.stringify(s);
  const bad: unknown[] = [null, undefined, 5, 'x', [], {}, { type: 'repeat' }, { type: 'repeat', notes: 'a', seq: 0 },
    { type: 'repeat', notes: [], seq: 0 }, { type: 'repeat', notes: [9], seq: 0 }, { type: 'repeat', notes: [0.5], seq: 0 },
    { type: 'repeat', notes: [0, 0], seq: 0 }, { type: 'repeat', notes: [0], seq: 1 }, { type: 'repeat', notes: [0] },
    { type: 'add', note: 0, seq: 0 }, { type: 'dance', seq: 0 }];
  for (const m of bad) assert.equal(echoRules.move(s, 'a', m, R), null, JSON.stringify(m));
  assert.equal(echoRules.move(s, 'zz', rep(s, s.melody), R), null);
  const s1 = echoRules.move(s, 'a', rep(s, s.melody), R)!;
  for (const m of [{ type: 'add', note: 9, seq: 1 }, { type: 'add', note: 'x', seq: 1 }, { type: 'add', note: 0, seq: 0 }, { type: 'add', seq: 1 }])
    assert.equal(echoRules.move(s1, 'a', m, R), null);
  assert.equal(JSON.stringify(s), frozen);
});

test('a right start of a longer melody is not a move yet; a wrong start is', () => {
  let s = echoRules.start([{ id: 'a' }], 1, seeded(11));
  s = echoRules.move(s, 'a', rep(s, s.melody), R)!;
  assert.equal(s.melody.length, 2);
  assert.equal(echoRules.move(s, 'a', rep(s, [s.melody[0]]), R), null);
  const t = echoRules.move(s, 'a', rep(s, [(s.melody[0] + 1) % s.pads]), R)!;
  assert.equal(t.hearts, ECHO_HEARTS - 1);
  assert.equal(t.last?.notes.length, 1);
});

test('a melody of 20 wins', () => {
  let s = echoRules.start([{ id: 'a' }], 1, seeded(2));
  let guard = 0;
  while (!s.over && guard++ < 100) s = echoRules.move(s, 'a', rep(s, s.melody), seeded(guard))!;
  assert.equal(s.won, true);
  assert.equal(s.melody.length, ECHO_WIN);
  assert.equal(s.hearts, ECHO_HEARTS);
  assert.equal(s.best, ECHO_WIN);
  assert.equal(echoRules.over(s), true);

  // with two kids the win comes with an add
  let t = echoRules.start(kids, 3, seeded(4));
  guard = 0;
  while (!t.over && guard++ < 200) {
    const who = t.order[t.turn];
    t = (t.phase === 'repeat' ? echoRules.move(t, who, rep(t, t.melody), R) : echoRules.move(t, who, { type: 'add', note: 1, seq: t.seq }, R))!;
  }
  assert.equal(t.won, true);
  assert.equal(t.melody.length, ECHO_WIN);
});

test('the same wrong attempt sent twice costs one heart', () => {
  const s = echoRules.start(kids, 1, seeded(3));
  const wrong = rep(s, [(s.melody[0] + 1) % s.pads]);
  const after = echoRules.move(s, 'a', wrong, R)!;
  assert.equal(after.hearts, s.hearts - 1);
  assert.equal(echoRules.move(after, 'a', wrong, R), null);
});
