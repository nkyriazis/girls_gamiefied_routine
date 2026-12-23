import assert from 'node:assert/strict';
import { rulesModule, int, ints, set, kidIds } from '../lib.mjs';

const { mazeRules, mazeStart, MAZE_DIRS, MAZE_SIZES, WALL_BIT, hasWall, slide, ownersFor } = await rulesModule('maze');
const DIR = { Up: 'up', Right: 'right', Down: 'down', Left: 'left' };
const ownersOf = (n) => ownersFor(kidIds(n));
const stateOf = (s) => ({
  w: 3, h: 3, walls: ints(s.walls), at: int(s.at), path: ints(s.path), fruit: set(s.fruit).map(int).sort((a, b) => a - b), fruitTotal: int(s.fruitTotal),
  door: int(s.door), owners: ownersOf(int(s.players)), moves: int(s.moves), done: s.done,
});
const seq = (k) => { let n = k; return () => ((n = (n * 48271) % 2147483647) / 2147483647) % 1; };

// Breadth-first over (place, fruit left): every move any kid may make is a slide of the rules
function explore(s, dirs = MAZE_DIRS) {
  const key = (p) => `${p.at}|${p.fruit.join(',')}`;
  const start = { at: s.at, fruit: s.fruit };
  const seen = new Map([[key(start), start]]);
  const edges = new Map();
  const queue = [start];
  while (queue.length) {
    const p = queue.shift();
    const out = [];
    for (const d of dirs) {
      const path = slide({ ...s, at: p.at, fruit: p.fruit }, d);
      if (!path) continue;
      const at = path[path.length - 1];
      const q = { at, fruit: p.fruit.filter((c) => c !== at) };
      out.push(key(q));
      if (!seen.has(key(q))) { seen.set(key(q), q); queue.push(q); }
    }
    edges.set(key(p), out);
  }
  return { seen, edges, key };
}
const wins = (s, p) => p.at === s.door && p.fruit.length === 0;

export default {
  rules: mazeRules,
  first: (s) => ({ state: stateOf(s), players: kidIds(int(s.players)) }),
  decode: (s) => stateOf(s),
  canon: (s) => s,
  event: (s) => {
    if (s.lastMove.tag === 'Again') return { again: true };
    const m = s.lastMove.value;
    return { user: `k${int(m.user)}`, move: { type: 'go', dir: DIR[m.dir.tag], from: int(m.from) } };
  },
  afterAgain: (s, _state, players) => ({ state: stateOf(s), players }),
  stat: (st, state, ev, s) => { if (s.done) st.done = (st.done ?? 0) + 1; if (s.moved && s.lastMove.tag === 'Go' && ints(s.path).length >= 3) st.long = (st.long ?? 0) + 1; },
  needs: (st, { applied, rejected, again }) => [applied < 500 && 'fewer than 500 moves played', rejected < 100 && 'fewer than 100 refusals', !(st.done > 0) && 'no game was finished', !(st.long > 0) && 'no slide of 3 cells', !(again > 0) && 'no «again»'].filter(Boolean),
  // `start` on the real sizes: a generated maze is always winnable from every state it can reach, only with both axes, and well formed
  startChecks() {
    const findings = new Set();
    let mazes = 0, states = 0;
    for (let level = 1; level <= 3; level++) for (let seed = 1; seed <= 120; seed++) for (const n of [1, 2, 3, 5]) {
      const ids = kidIds(n);
      const s = mazeStart(ids, level, seq(seed * 7919 + level));
      const { w, h, fruit } = MAZE_SIZES[level];
      mazes++;
      assert.equal(s.w, w); assert.equal(s.h, h); assert.equal(s.walls.length, w * h);
      assert.equal(s.fruit.length, fruit); assert.equal(s.fruitTotal, fruit); assert.deepEqual(s.path, [s.at]); assert.equal(s.moves, 0); assert.equal(s.done, false);
      assert.deepEqual(s.fruit, [...s.fruit].sort((a, b) => a - b));
      assert.equal(new Set([s.at, s.door, ...s.fruit]).size, fruit + 2, 'creature, door and fruit on different cells');
      for (const c of s.fruit.concat(s.door, s.at)) assert.ok(c >= 0 && c < w * h);
      // walls agree between neighbours, the border is closed
      for (let c = 0; c < w * h; c++) {
        if (c < w) assert.ok(hasWall(s, c, 'up')); if (c >= w * (h - 1)) assert.ok(hasWall(s, c, 'down'));
        if (c % w === 0) assert.ok(hasWall(s, c, 'left')); if (c % w === w - 1) assert.ok(hasWall(s, c, 'right'));
        if (c % w < w - 1) assert.equal(hasWall(s, c, 'right'), hasWall(s, c + 1, 'left'));
        if (c < w * (h - 1)) assert.equal(hasWall(s, c, 'down'), hasWall(s, c + w, 'up'));
      }
      // the door is a dead end, in another row and column than the start
      assert.equal(MAZE_DIRS.filter((d) => !hasWall(s, s.door, d)).length, 1, 'door is a dead end');
      assert.notEqual(Math.floor(s.door / w), Math.floor(s.at / w)); assert.notEqual(s.door % w, s.at % w);
      // owners: every direction has a kid, kids are the players, and with 2+ nobody owns both axes
      for (const d of MAZE_DIRS) { assert.ok(s.owners[d].length >= 1); for (const id of s.owners[d]) assert.ok(ids.includes(id)); }
      if (n >= 2) for (const id of ids) assert.ok(!(s.owners.up.includes(id) && s.owners.left.includes(id)), `${id} owns both axes`);
      if (n >= 2) for (const id of ids) assert.ok(!(s.owners.down.includes(id) && s.owners.right.includes(id)) && !(s.owners.up.includes(id) && s.owners.right.includes(id)) && !(s.owners.down.includes(id) && s.owners.left.includes(id)), `${id} owns both axes`);
      // from every state the kids can reach, a win is still reachable (no soft lock), and some move exists until then
      if (n === 1) {
        const { seen, edges, key } = explore(s);
        states += seen.size;
        const canWin = new Set([...seen].filter(([, p]) => wins(s, p)).map(([k]) => k));
        let grew = true;
        while (grew) { grew = false; for (const [k, outs] of edges) if (!canWin.has(k) && outs.some((o) => canWin.has(o))) { canWin.add(k); grew = true; } }
        for (const [k, p] of seen) if (!wins(s, p) && !canWin.has(k)) findings.add(`level ${level}: a reachable state (at ${p.at}, fruit ${p.fruit}) can't reach the win; maze seed ${seed}`);
        if (![...seen.values()].some((p) => wins(s, p))) findings.add(`level ${level}: unsolvable maze, seed ${seed}`);
        // both axes are needed: with only up/down, or only left/right, the door is never reached
        for (const axis of [['up', 'down'], ['left', 'right']]) {
          const one = explore(s, axis);
          if ([...one.seen.values()].some((p) => wins(s, p))) findings.add(`level ${level}: solvable with only ${axis}, seed ${seed}`);
        }
      }
    }
    console.log(`  maze start: ${mazes} mazes on the real sizes, ${states} states searched`);
    return [...findings];
  },
};
