import type { FunRules } from './types';

// Λέξεις (🔤): its rules (shared/fun/types.ts says what they must do).

export interface WordsState { over: boolean }

export const wordsRules: FunRules<WordsState> = {
  players: { min: 1, max: 6 },
  start: () => ({ over: false }),
  move: () => null,
  over: s => s.over,
};
