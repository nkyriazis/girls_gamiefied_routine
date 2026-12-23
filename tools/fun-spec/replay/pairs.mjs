import assert from 'node:assert/strict';
import { rulesModule } from '../lib.mjs';
import { int, ints, kid, kidIds } from '../lib.mjs';

const { PAIRS_BY_LEVEL, PAIRS_PICTURES, pairsRules } = await rulesModule('pairs');

const stateOf = (s, order) => ({
  cards: ints(s.cards), found: ints(s.found).map(kid), open: ints(s.open), turn: kid(int(s.turn)), flips: int(s.flips), order,
});
const seq = (k) => { let n = 1; return () => ((n = (n * 48271) % 2147483647) / 2147483647) % 1 || k; };

export default {
  rules: pairsRules,
  first: (s) => { const players = kidIds(int(s.players)); return { state: stateOf(s, players), players }; },
  decode: (s, players) => stateOf(s, players),
  // alone, after a miss the same flip is a fresh one (a miss stays open, the turn is hers again): the design can't tell it
  repeatOk: (s) => s.order.length === 1 && s.open.length === 2,
  canon: (s) => s,
  event: (s) => {
    if (s.lastMove.tag === 'Again') return { again: true };
    const m = s.lastMove.value;
    return { user: kid(int(m.user)), move: { type: 'flip', index: int(m.index) } };
  },
  // the same game under a new deal, the kid who went second first: the spec keeps seats, so ids are relabelled
  afterAgain: (s, _state, players) => ({ state: stateOf(s, players), players }),
  stat: (st, _state, ev, s) => { st.hits = (st.hits ?? 0) + (ints(s.found).filter((f) => f >= 0).length === 2 && s.moved && s.open.length === 0 ? 1 : 0); st.over ??= 0; if (s.completed) st.over++; },
  needs: (st, { applied, rejected, again }) => [applied < 500 && 'fewer than 500 moves played', rejected < 100 && 'fewer than 100 refusals', !(st.over > 0) && 'no game was finished', !(again > 0) && 'no «again»', !(st.hits > 0) && 'no pair was ever found'].filter(Boolean),
  // `start`: a deal is whole pairs of distinct pictures, face down, the first kid on turn
  startChecks() {
    for (let level = 1; level <= 3; level++) for (let n = 1; n <= 6; n++) for (let seed = 1; seed <= 40; seed++) {
      const players = kidIds(n).map((id) => ({ id }));
      const s = pairsRules.start(players, level, seq(seed));
      const pairs = PAIRS_BY_LEVEL[level];
      assert.equal(s.cards.length, 2 * pairs);
      const count = new Map();
      for (const c of s.cards) { assert.ok(Number.isInteger(c) && c >= 0 && c < PAIRS_PICTURES.length); count.set(c, (count.get(c) ?? 0) + 1); }
      assert.equal(count.size, pairs, 'distinct pictures');
      for (const v of count.values()) assert.equal(v, 2, 'every picture twice');
      assert.deepEqual(s.found, s.cards.map(() => null));
      assert.deepEqual(s.open, []);
      assert.equal(s.turn, players[0].id);
      assert.equal(s.flips, 0);
      assert.deepEqual(s.order, players.map((p) => p.id));
      assert.equal(pairsRules.over(s), false);
    }
  },
};
