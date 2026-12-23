import type { FunLevel, FunPlayer, FunRules, Random } from './types';

// Ηχώ (🎵): a melody grows by one note a turn. The kid on turn repeats it whole, then adds a note of her own; the
// next kid repeats that. Played together, with 3 hearts for the team, for the longest melody (shared/fun/types.ts
// says what the rules must do).

export const ECHO_HEARTS = 3;
/** The melody that wins the game */
export const ECHO_WIN = 20;
export const ECHO_PADS: Record<FunLevel, number> = { 1: 4, 2: 5, 3: 6 };

export interface EchoLast {
  by: string;
  /** repeat: a right attempt; wrong: a wrong one (as far as it went); add: the one note she added */
  kind: 'repeat' | 'wrong' | 'add';
  notes: number[];
}

export interface EchoState {
  pads: number;
  melody: number[];
  /** The kids in turn order */
  order: string[];
  /** Index in `order` of the kid on turn */
  turn: number;
  /** repeat: she plays the melody back; add: she adds a note (only with 2 or more kids) */
  phase: 'repeat' | 'add';
  hearts: number;
  /** The longest melody the team repeated right */
  best: number;
  over: boolean;
  won: boolean;
  /** Counts every move; a move names the one it follows, so a repeat means nothing */
  seq: number;
  last: EchoLast | null;
}

const note = (random: Random, pads: number) => Math.floor(random() * pads) % pads;
const isNote = (x: unknown, pads: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < pads;

export const echoRules: FunRules<EchoState> = {
  players: { min: 1, max: 6 },
  start(players: FunPlayer[], level: FunLevel, random: Random): EchoState {
    const pads = ECHO_PADS[level];
    return {
      pads, melody: [note(random, pads)], order: players.map(p => p.id), turn: 0, phase: 'repeat',
      hearts: ECHO_HEARTS, best: 0, over: false, won: false, seq: 0, last: null
    };
  },
  move(state, userId, move, random) {
    if (state.over || state.order[state.turn] !== userId) return null;
    if (typeof move !== 'object' || move === null) return null;
    const m = move as { type?: unknown; notes?: unknown; note?: unknown; seq?: unknown };
    // The state she saw when she played: the same attempt sent twice would cost two hearts
    if (m.seq !== state.seq) return null;
    const next = state.order.length === 1 ? 0 : (state.turn + 1) % state.order.length;
    if (m.type === 'repeat') {
      if (state.phase !== 'repeat' || !Array.isArray(m.notes)) return null;
      const notes = m.notes as unknown[];
      if (notes.length < 1 || notes.length > state.melody.length || !notes.every(n => isNote(n, state.pads))) return null;
      const got = notes as number[];
      const wrongAt = got.findIndex((n, i) => n !== state.melody[i]);
      if (wrongAt < 0 && got.length < state.melody.length) return null; // not all of it yet
      const seq = state.seq + 1;
      if (wrongAt >= 0) {
        const hearts = state.hearts - 1;
        return {
          ...state, hearts, over: hearts <= 0, seq,
          last: { by: userId, kind: 'wrong', notes: got.slice(0, wrongAt + 1) }
        };
      }
      const best = Math.max(state.best, state.melody.length);
      const last: EchoLast = { by: userId, kind: 'repeat', notes: got };
      if (state.order.length === 1) {
        const melody = [...state.melody, note(random, state.pads)];
        const won = melody.length >= ECHO_WIN;
        return { ...state, melody, best: won ? melody.length : best, over: won, won, seq, last };
      }
      return { ...state, phase: 'add', best, seq, last };
    }
    if (m.type === 'add') {
      if (state.phase !== 'add' || !isNote(m.note, state.pads)) return null;
      const melody = [...state.melody, m.note];
      const won = melody.length >= ECHO_WIN;
      return {
        ...state, melody, turn: next, phase: 'repeat', best: won ? melody.length : state.best, over: won, won,
        seq: state.seq + 1, last: { by: userId, kind: 'add', notes: [m.note] }
      };
    }
    return null;
  },
  over: s => s.over,
};
