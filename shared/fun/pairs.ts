import type { FunLevel, FunRules, Random } from './types';

// Ζευγάρια (🃏): its rules (shared/fun/types.ts says what they must do).

/** The pictures a deal draws from, all clearly different; a card holds an index into this list */
export const PAIRS_PICTURES: readonly string[] = [
  'fox', 'kite', 'snail', 'lemon', 'whale', 'octopus', 'balloon', 'icecream', 'hedgehog', 'mushroom', 'boat', 'cactus',
  'owl', 'key', 'rainbow', 'watermelon', 'dinosaur', 'strawberry', 'penguin', 'bicycle', 'pumpkin', 'duck', 'butterfly',
  'telescope', 'guitar', 'pig', 'teapot', 'rocket', 'sunflower', 'crab', 'cupcake', 'umbrella',
];

export const PAIRS_BY_LEVEL: Record<FunLevel, number> = { 1: 6, 2: 10, 3: 15 };

export interface PairsState {
  /** Each card's picture (an index into PAIRS_PICTURES), face down in a grid */
  cards: number[];
  /** Per card: the kid who found its pair, or null while it is still face down */
  found: (string | null)[];
  /** The cards turned over now: 0-2. A miss leaves its two here until the next flip, which starts a fresh pair. */
  open: number[];
  /** The kid on turn; a miss has already passed it on */
  turn: string;
  /** Cards turned over so far */
  flips: number;
  /** The kids, in turn order */
  order: string[];
}

function shuffled<T>(items: T[], random: Random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pairsRules: FunRules<PairsState> = {
  players: { min: 1, max: 6 },
  start(players, level, random) {
    const n = PAIRS_BY_LEVEL[level] ?? PAIRS_BY_LEVEL[1];
    const pictures = shuffled(PAIRS_PICTURES.map((_, i) => i), random).slice(0, n);
    const cards = shuffled([...pictures, ...pictures], random);
    return { cards, found: cards.map(() => null), open: [], turn: players[0].id, flips: 0, order: players.map(p => p.id) };
  },
  move(state, userId, move) {
    if (userId !== state.turn || typeof move !== 'object' || move === null) return null;
    const m = move as { type?: unknown; index?: unknown };
    if (m.type !== 'flip' || typeof m.index !== 'number' || !Number.isInteger(m.index)) return null;
    const i = m.index;
    if (i < 0 || i >= state.cards.length || state.found[i] !== null) return null;
    const flips = state.flips + 1;
    // The first card of a pair (a miss still open is left behind)
    if (state.open.length !== 1) return { ...state, open: [i], flips };
    const first = state.open[0];
    if (first === i) return null;
    if (state.cards[first] === state.cards[i]) {
      const found = state.found.slice();
      found[first] = userId;
      found[i] = userId;
      return { ...state, found, open: [], flips };
    }
    const next = state.order[(state.order.indexOf(userId) + 1) % state.order.length];
    return { ...state, open: [first, i], turn: next, flips };
  },
  over: s => s.found.every(f => f !== null),
};
