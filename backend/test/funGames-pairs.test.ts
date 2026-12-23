import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairsRules, PAIRS_PICTURES, type PairsState } from '../../shared/fun/pairs';

function seeded(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}
const kids = [{ id: 'a' }, { id: 'b' }];
const deal = (level: 1 | 2 | 3 = 1, players = kids) => pairsRules.start(players, level, seeded(7));
const mv = (s: PairsState, u: string, index: number) => pairsRules.move(s, u, { type: 'flip', index }, seeded(1));
const partner = (s: PairsState, i: number) => s.cards.findIndex((c, j) => j !== i && c === s.cards[i]);
const other = (s: PairsState, i: number) => s.cards.findIndex((c, j) => c !== s.cards[i] && j !== i);

test('the list has about 60 distinct pictures', () => {
  assert.ok(PAIRS_PICTURES.length >= 58);
  assert.equal(new Set(PAIRS_PICTURES).size, PAIRS_PICTURES.length);
});

test('a deal has 6 / 10 / 15 pairs, each picture twice, no two alike', () => {
  for (const [level, n] of [[1, 6], [2, 10], [3, 15]] as const) {
    const s = deal(level);
    assert.equal(s.cards.length, n * 2);
    const counts = new Map<number, number>();
    for (const c of s.cards) counts.set(c, (counts.get(c) ?? 0) + 1);
    assert.equal(counts.size, n);
    assert.ok([...counts.values()].every(v => v === 2));
    assert.ok(s.cards.every(c => PAIRS_PICTURES[c] !== undefined));
    assert.equal(s.turn, 'a');
  }
});

test('a match is kept and the kid plays again', () => {
  const s = deal();
  const s1 = mv(s, 'a', 0)!;
  assert.deepEqual(s1.open, [0]);
  const s2 = mv(s1, 'a', partner(s, 0))!;
  assert.equal(s2.found[0], 'a');
  assert.equal(s2.found[partner(s, 0)], 'a');
  assert.deepEqual(s2.open, []);
  assert.equal(s2.turn, 'a');
  assert.equal(s2.flips, 2);
});

test('a miss passes the turn and stays open until the next flip', () => {
  const s = deal();
  const s2 = mv(mv(s, 'a', 0)!, 'a', other(s, 0))!;
  assert.equal(s2.open.length, 2);
  assert.equal(s2.turn, 'b');
  assert.equal(mv(s2, 'a', 1), null);
  const s3 = mv(s2, 'b', 3)!;
  assert.deepEqual(s3.open, [3]);
  assert.equal(s3.turn, 'b');
});

test('illegal moves are null and nothing is mutated', () => {
  const s = deal();
  const copy = JSON.stringify(s);
  assert.equal(mv(s, 'b', 0), null);
  assert.equal(mv(s, 'a', -1), null);
  assert.equal(mv(s, 'a', 99), null);
  assert.equal(mv(s, 'a', 1.5), null);
  for (const bad of [null, undefined, 5, 'flip', {}, { type: 'flip' }, { type: 'flip', index: '1' }, { type: 'x', index: 1 }]) {
    assert.equal(pairsRules.move(s, 'a', bad, seeded(1)), null);
  }
  const s1 = mv(s, 'a', 0)!;
  assert.equal(mv(s1, 'a', 0), null); // the same card twice
  const s2 = mv(s1, 'a', partner(s, 0))!;
  assert.equal(mv(s2, 'a', 0), null); // a found card
  assert.equal(JSON.stringify(s), copy);
});

test('a solo kid keeps the turn after a miss, and the game ends when all are found', () => {
  let s = deal(1, [{ id: 'a' }]);
  s = mv(mv(s, 'a', 0)!, 'a', other(s, 0))!;
  assert.equal(s.turn, 'a');
  assert.equal(pairsRules.over(s), false);
  for (let i = 0; i < s.cards.length; i++) {
    if (s.found[i] !== null) continue;
    s = mv(mv(s, 'a', i)!, 'a', partner(s, i))!;
  }
  assert.ok(pairsRules.over(s));
  assert.ok(s.found.every(f => f === 'a'));
});

test('state is plain JSON', () => {
  const s = mv(deal(), 'a', 0)!;
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});
