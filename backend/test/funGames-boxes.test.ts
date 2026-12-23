import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxEdges, boxesRules, edgeCount, scores, type BoxesState } from '../../shared/fun/boxes';

const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const P = (grade?: number) => [{ id: 'a', grade }, { id: 'b', grade: grade === undefined ? undefined : 3 }];

test('sizes by level, and every line is free at the start without grades', () => {
  for (const [lvl, cols, rows] of [[1, 4, 3], [2, 5, 4], [3, 6, 5]] as const) {
    const s = boxesRules.start(P(), lvl, seeded(1));
    assert.equal(s.cols, cols); assert.equal(s.rows, rows);
    assert.equal(s.edges.length, edgeCount(cols, rows));
    assert.ok(s.edges.every(e => e === null)); assert.deepEqual(s.head, [0, 0]);
  }
});

test('head start: one box per grade below the highest, max 3, apart, sides drawn', () => {
  for (let seed = 1; seed < 40; seed++) {
    const s = boxesRules.start([{ id: 'a', grade: 5 }, { id: 'b', grade: 3 }, { id: 'c', grade: 1 }], 3, seeded(seed));
    assert.deepEqual(s.head, [0, 2, 3]);
    assert.deepEqual(scores(s), [0, 2, 3]);
    s.boxes.forEach((o, b) => {
      if (o === null) return;
      for (const e of boxEdges(s.cols, s.rows, b % s.cols, Math.floor(b / s.cols))) assert.equal(s.edges[e], o);
      s.boxes.forEach((o2, b2) => {
        if (b2 !== b && o2 !== null) assert.ok(Math.abs(b % s.cols - b2 % s.cols) >= 2 || Math.abs(Math.floor(b / s.cols) - Math.floor(b2 / s.cols)) >= 2);
      });
    });
  }
});

test('a missing grade gets no head start', () => {
  assert.deepEqual(boxesRules.start([{ id: 'a', grade: 5 }, { id: 'b' }], 1, seeded(2)).head, [0, 0]);
});

test('turns pass, closing a box keeps the turn, bad moves are null and nothing mutates', () => {
  let s = boxesRules.start(P(), 1, seeded(3));
  const copy = JSON.stringify(s);
  for (const junk of [null, 1, 'x', [], {}, { type: 'line' }, { type: 'line', edge: -1 }, { type: 'line', edge: 1.5 }, { type: 'line', edge: 999 }, { type: 'line', edge: '1' }, { type: 'x', edge: 1 }]) {
    assert.equal(boxesRules.move(s, 'a', junk, Math.random), null);
  }
  assert.equal(boxesRules.move(s, 'b', { type: 'line', edge: 0 }, Math.random), null);
  assert.equal(JSON.stringify(s), copy);
  const [t, b, l, r] = boxEdges(s.cols, s.rows, 0, 0);
  s = boxesRules.move(s, 'a', { type: 'line', edge: t }, Math.random)!; assert.equal(s.turn, 1);
  assert.equal(boxesRules.move(s, 'a', { type: 'line', edge: b }, Math.random), null);
  s = boxesRules.move(s, 'b', { type: 'line', edge: b }, Math.random)!;
  s = boxesRules.move(s, 'a', { type: 'line', edge: l }, Math.random)!;
  assert.equal(boxesRules.move(s, 'b', { type: 'line', edge: l }, Math.random), null);
  s = boxesRules.move(s, 'b', { type: 'line', edge: r }, Math.random)!;
  assert.equal(s.boxes[0], 1); assert.equal(s.turn, 1); assert.equal(s.last, r);
});

test('one line can close two boxes; the game ends when every box is closed', () => {
  const rnd = seeded(9);
  for (const n of [2, 3, 4]) {
    let s: BoxesState = boxesRules.start(Array.from({ length: n }, (_, i) => ({ id: `k${i}` })), 2, rnd);
    let guard = 0;
    while (!boxesRules.over(s) && guard++ < 500) {
      const free = s.edges.flatMap((e, i) => (e === null ? i : []));
      s = boxesRules.move(s, s.ids[s.turn], { type: 'line', edge: free[Math.floor(rnd() * free.length)] }, rnd)!;
      assert.ok(s);
    }
    assert.ok(boxesRules.over(s)); assert.ok(s.edges.every(e => e !== null));
    assert.equal(scores(s).reduce((a, b) => a + b, 0), s.cols * s.rows);
    assert.equal(boxesRules.move(s, s.ids[0], { type: 'line', edge: 0 }, rnd), null);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  }
  // a line shared by two boxes
  let s = boxesRules.start(P(), 1, seeded(4));
  const shared = boxEdges(s.cols, s.rows, 0, 0)[3];
  const need = [...boxEdges(s.cols, s.rows, 0, 0), ...boxEdges(s.cols, s.rows, 1, 0)].filter((e, i, a) => a.indexOf(e) === i && e !== shared);
  const edges = s.edges.slice(); need.forEach(e => { edges[e] = 0; });
  s = { ...s, edges };
  s = boxesRules.move(s, 'a', { type: 'line', edge: shared }, Math.random)!;
  assert.equal(s.boxes[0], 0); assert.equal(s.boxes[1], 0); assert.equal(s.turn, 0);
});

test('head start: a board too small for all of them promises only the boxes it gave', () => {
  for (const grades of [[3, 4, 5, 6], [3, 3, 6, 6], [1, 2, 3, 6]]) for (const level of [1, 2, 3] as const) for (let n = 1; n <= 20; n++) {
    const s = boxesRules.start(grades.map((grade, i) => ({ id: `k${i}`, grade })), level, seeded(n));
    assert.deepEqual(s.head, grades.map((_, i) => s.boxes.filter(o => o === i).length));
    assert.ok(s.head[0] >= s.head[3] && s.head[0] > 0);
  }
});
