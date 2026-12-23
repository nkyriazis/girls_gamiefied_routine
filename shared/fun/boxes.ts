import type { FunRules } from './types';

// Κουτάκια (🟦): its rules (shared/fun/types.ts says what they must do).

export interface BoxesState { over: boolean }

export const boxesRules: FunRules<BoxesState> = {
  players: { min: 2, max: 6 },
  start: () => ({ over: false }),
  move: () => null,
  over: s => s.over,
};
