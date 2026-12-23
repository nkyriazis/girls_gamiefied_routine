import type { FunRules } from './types';

// Ζευγάρια (🃏): its rules (shared/fun/types.ts says what they must do).

export interface PairsState { over: boolean }

export const pairsRules: FunRules<PairsState> = {
  players: { min: 1, max: 6 },
  start: () => ({ over: false }),
  move: () => null,
  over: s => s.over,
};
