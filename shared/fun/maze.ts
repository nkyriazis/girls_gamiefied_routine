import type { FunRules } from './types';

// Λαβύρινθος (🌀): its rules (shared/fun/types.ts says what they must do).

export interface MazeState { over: boolean }

export const mazeRules: FunRules<MazeState> = {
  players: { min: 1, max: 6 },
  start: () => ({ over: false }),
  move: () => null,
  over: s => s.over,
};
