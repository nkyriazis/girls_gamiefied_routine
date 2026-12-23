import type { FunRules } from './types';

// Ζωγραφιές (🎨): its rules (shared/fun/types.ts says what they must do).

export interface DrawState { over: boolean }

export const drawRules: FunRules<DrawState> = {
  players: { min: 2, max: 6 },
  start: () => ({ over: false }),
  move: () => null,
  over: s => s.over,
};
