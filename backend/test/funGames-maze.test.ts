import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAZE_DIRS, MAZE_SIZES, mazeRules, ownersFor, type MazeDir, type MazeState } from '../../shared/fun/maze';
import type { FunLevel } from '../../shared/fun/types';

// Maze for two: seeded random, so every maze here is the same every run
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const kids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `u${i + 1}` }));
const start = (seed: number, level: FunLevel = 1, n = 2) => mazeRules.start(kids(n), level, seeded(seed));
const go = (s: MazeState, who: string, dir: MazeDir) => mazeRules.move(s, who, { type: 'go', dir, from: s.at }, seeded(1));
const ownerOf = (s: MazeState, dir: MazeDir) => s.owners[dir][0];

// Every state (creature, fruit still out) one can reach by sliding, searched whole; returns the shortest win (as dirs) or null
function solve(s0: MazeState): MazeDir[] | null {
  const seen = new Set<string>([`${s0.at}:${s0.fruit.join(',')}`]);
  const queue: Array<{ s: MazeState; dirs: MazeDir[] }> = [{ s: s0, dirs: [] }];
  while (queue.length) {
    const { s, dirs } = queue.shift() as { s: MazeState; dirs: MazeDir[] };
    for (const d of MAZE_DIRS) {
      const n = mazeRules.move(s, ownerOf(s, d), { type: 'go', dir: d, from: s.at }, seeded(1));
      if (!n) continue;
      if (n.done) return [...dirs, d];
      const key = `${n.at}:${n.fruit.join(',')}`;
      if (!seen.has(key)) { seen.add(key); queue.push({ s: n, dirs: [...dirs, d] }); }
    }
  }
  return null;
}

test('every maze is solvable, with the fruit and the door reachable, at every level', () => {
  for (const level of [1, 2, 3] as FunLevel[]) {
    for (let seed = 1; seed <= 25; seed++) {
      const s = start(seed, level);
      const { w, h, fruit } = MAZE_SIZES[level];
      assert.equal(s.walls.length, w * h);
      assert.equal(s.fruit.length, fruit);
      assert.equal(new Set([s.at, s.door, ...s.fruit]).size, fruit + 2, 'creature, door and fruit all differ');
      assert.ok(solve(s), `level ${level} seed ${seed} has no way through`);
    }
  }
});

test('the walls agree on both sides of every edge, and the border is closed', () => {
  const s = start(7, 3);
  for (let c = 0; c < s.w * s.h; c++) {
    if (c % s.w < s.w - 1) assert.equal((s.walls[c] & 2) !== 0, (s.walls[c + 1] & 8) !== 0);
    if (c < s.w * (s.h - 1)) assert.equal((s.walls[c] & 4) !== 0, (s.walls[c + s.w] & 1) !== 0);
    if (c < s.w) assert.ok(s.walls[c] & 1);
    if (c % s.w === 0) assert.ok(s.walls[c] & 8);
  }
});

test('no one can finish alone: the door is in another row and column, and a solution uses both axes', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const s = start(seed, 1 + (seed % 3) as FunLevel);
    assert.notEqual(Math.floor(s.door / s.w), Math.floor(s.at / s.w));
    assert.notEqual(s.door % s.w, s.at % s.w);
    const dirs = solve(s) as MazeDir[];
    assert.ok(dirs.some(d => d === 'up' || d === 'down'));
    assert.ok(dirs.some(d => d === 'left' || d === 'right'));
  }
  const two = start(3);
  assert.notEqual(ownerOf(two, 'up'), ownerOf(two, 'left'));
  assert.equal(ownerOf(two, 'up'), ownerOf(two, 'down'));
});

test('the directions are shared out evenly', () => {
  const ids = (n: number) => kids(n).map(k => k.id);
  assert.deepEqual(ownersFor(ids(1)), { up: ['u1'], down: ['u1'], left: ['u1'], right: ['u1'] });
  assert.deepEqual(ownersFor(ids(3)), { up: ['u1'], down: ['u1'], left: ['u2'], right: ['u3'] });
  assert.deepEqual(ownersFor(ids(4)), { up: ['u1'], down: ['u2'], left: ['u3'], right: ['u4'] });
  const six = ownersFor(ids(6));
  for (const id of ids(6)) assert.ok(MAZE_DIRS.some(d => six[d].includes(id)));
});

test('only the owner of a direction moves, from where the creature is, and a repeat is null', () => {
  const s = start(11);
  const dir = MAZE_DIRS.find(d => mazeRules.move(s, ownerOf(s, d), { type: 'go', dir: d, from: s.at }, seeded(1))) as MazeDir;
  const other = s.owners[dir][0] === 'u1' ? 'u2' : 'u1';
  assert.equal(go(s, other, dir), null);
  const after = go(s, ownerOf(s, dir), dir) as MazeState;
  assert.ok(after && after.moves === 1 && after.path[0] === s.at && after.path[after.path.length - 1] === after.at);
  assert.equal(mazeRules.move(s, ownerOf(s, dir), { type: 'go', dir, from: after.at }, seeded(1)), null);
  assert.equal(s.moves, 0, 'the old state is untouched');
});

test('bad moves are null and never throw', () => {
  const s = start(5);
  for (const m of [undefined, null, 5, 'up', {}, { type: 'go' }, { type: 'go', dir: 'sideways', from: s.at }, { type: 'go', dir: 'up', from: '3' }, { type: 'go', dir: 'up' }, { type: 'x', dir: 'up', from: s.at }]) {
    assert.equal(mazeRules.move(s, 'u1', m, seeded(1)), null);
  }
  assert.equal(go(s, 'nobody', 'up'), null);
});

test('a slide stops at a wall, a side opening, a fruit or the door, and a shut door holds it', () => {
  const s = start(2, 2);
  for (const d of MAZE_DIRS) {
    const n = go(s, ownerOf(s, d), d);
    if (!n) continue;
    const mid = n.path.slice(1, -1);
    // never passes over a fruit or the door
    assert.ok(mid.every(c => !s.fruit.includes(c) && c !== s.door));
  }
  // play the shortest solution: ends on the door with no fruit left
  let cur = s;
  for (const d of solve(s) as MazeDir[]) cur = go(cur, ownerOf(cur, d), d) as MazeState;
  assert.ok(cur.done && cur.at === cur.door && cur.fruit.length === 0);
  assert.ok(mazeRules.over(cur));
  assert.equal(go(cur, 'u1', 'up'), null, 'nothing after the end');
});

test('the state is small plain JSON', () => {
  const s = start(9, 3, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.ok(JSON.stringify(s).length < 2000);
});
