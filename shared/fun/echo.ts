import type { FunRules } from './types';

// Ηχώ (🎵): its rules (shared/fun/types.ts says what they must do).

export interface EchoState { over: boolean }

export const echoRules: FunRules<EchoState> = {
  players: { min: 1, max: 6 },
  start: () => ({ over: false }),
  move: () => null,
  over: s => s.over,
};
