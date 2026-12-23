import assert from 'node:assert/strict';
import { rulesModule, int, ints, kidIds } from '../lib.mjs';

const { boxesRules, boxesStart, boxEdges, edgeCount, HEAD_START_MAX } = await rulesModule('boxes');
const nul = (a) => a.map((x) => (x < 0 ? null : x));
const stateOf = (s, ids) => {
  const n = ids.length, ho = int(s.headOwner);
  return {
    cols: 2, rows: 2, ids, edges: nul(ints(s.edges)), boxes: nul(ints(s.boxes)),
    head: ids.map((_, i) => (int(s.headBox) >= 0 && i === ho ? 1 : 0)), turn: int(s.turn), last: nul([int(s.last)])[0], over: s.over,
  };
};
const seq = (k) => { let n = k; return () => ((n = (n * 48271) % 2147483647) / 2147483647) % 1; };

export default {
  rules: boxesRules,
  first: (s) => { const ids = kidIds(int(s.players)); return { state: stateOf(s, ids), players: ids }; },
  decode: (s, ids) => stateOf(s, ids),
  canon: (s) => s,
  event: (s) => {
    if (s.lastMove.tag === 'Again') return { again: true };
    const m = s.lastMove.value;
    return { user: `k${int(m.user)}`, move: { type: 'line', edge: int(m.edge) } };
  },
  afterAgain: (s, _state, ids) => ({ state: stateOf(s, ids), players: ids }),
  stat: (st, state, ev, s) => {
    if (s.moved && ints(s.boxes).filter((b) => b >= 0).length > (st.maxOwned ?? 0)) st.maxOwned = ints(s.boxes).filter((b) => b >= 0).length;
    if (s.completed || s.over) st.over = (st.over ?? 0) + 1;
    if (int(s.headBox) >= 0) st.head = (st.head ?? 0) + 1;
  },
  needs: (st, { applied, rejected, again }) => [applied < 500 && 'fewer than 500 moves played', rejected < 100 && 'fewer than 100 refusals', !(st.over > 0) && 'no game was finished', !(again > 0) && 'no «again»', !(st.head > 0) && 'no head start'].filter(Boolean),
  // `start`: board size by level, head start by grade gap (max 3, placed apart, all sides drawn), first kid on turn
  startChecks() {
    const findings = new Set();
    const sizes = { 1: [4, 3], 2: [5, 4], 3: [6, 5] };
    for (let level = 1; level <= 3; level++) for (let seed = 1; seed <= 60; seed++) {
      const gradeSets = [[], [3, 5], [5, 3], [3, 3], [3, 8], [3, 5, 6], [3, 4, 5, 6], [3, 3, 6, 6], [1, 2, 3, 6], [undefined, 4]];
      for (const grades of gradeSets) {
        const players = (grades.length ? grades : [undefined, undefined]).map((g, i) => ({ id: `k${i}`, grade: g }));
        const s = boxesStart(players, level, seq(seed));
        const [cols, rows] = sizes[level];
        assert.equal(s.cols, cols); assert.equal(s.rows, rows);
        assert.equal(s.edges.length, edgeCount(cols, rows)); assert.equal(s.boxes.length, cols * rows);
        assert.equal(s.turn, 0); assert.equal(s.last, null); assert.equal(s.over, false);
        const known = players.map((p) => p.grade).filter((g) => typeof g === 'number');
        const top = known.length ? Math.max(...known) : 0;
        // what the grades ask for; only a small board with 3 or more kids may give less, never more, and never a 0 to the one furthest behind
        const wanted = players.map((p) => (typeof p.grade === 'number' ? Math.min(HEAD_START_MAX, top - p.grade) : 0));
        players.forEach((_, i) => (players.length <= 2 ? assert.equal(s.head[i], wanted[i]) : assert.ok(s.head[i] <= wanted[i])));
        if (Math.max(...wanted) > 0) assert.ok(s.head[wanted.indexOf(Math.max(...wanted))] > 0);
        // every head-start box is its kid's, with all four lines, and no two touch (not even by a corner)
        const owned = s.boxes.map((b, i) => [b, i]).filter(([b]) => b !== null);
        const ownedBy = players.map((_, k) => owned.filter(([b]) => b === k).length);
        if (ownedBy.some((o, k) => o !== s.head[k])) { findings.add(`level ${level}, grades ${JSON.stringify(grades)}: head says ${JSON.stringify(s.head)} but fewer boxes are given (the head start can't be placed apart on a ${cols}x${rows} board, so the screen would promise boxes the kid doesn't have)`); continue; }
        for (const [b, i] of owned) for (const e of boxEdges(cols, rows, i % cols, Math.floor(i / cols))) assert.equal(s.edges[e], b);
        assert.equal(s.edges.filter((e) => e !== null).length, new Set(owned.flatMap(([, i]) => boxEdges(cols, rows, i % cols, Math.floor(i / cols)))).size, 'no line without a box');
        for (const [, a] of owned) for (const [, b] of owned) if (a !== b) assert.ok(Math.abs((a % cols) - (b % cols)) >= 2 || Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) >= 2, 'apart');
        assert.equal(boxesRules.over(s), false);
      }
    }
    return [...findings];
  },
};
