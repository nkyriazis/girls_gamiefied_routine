// The group game's turns (#26). The server accepts an answer only from the player on turn, for the
// question on screen, and the screen shows the same player on turn: one rule, here.
//
// Type imports only, so the backend (CommonJS) and the frontend (Vite) can both load it.

import type { GroupGame } from './types';

/**
 * Why the server refuses to start a game (db.ts's GameRefusal, sent as the 400's `reason`): the setup words each
 * in its own voice, keyed by it, and says its generic line for anything else (a body the schema refused).
 */
export type GameRefusalReason = 'size' | 'unknown-player' | 'no-questions';

/** The question on screen, counted across rounds (answers accumulate across rounds). */
export const currentQuestion = (g: GroupGame): number =>
  (g.currentRound - 1) * g.questionsPerRound + g.currentQuestionIndex;

/**
 * The player on turn: the first one, in the game's order, who hasn't answered the question on
 * screen. `players` leaves out the kids no longer in the config (their turn never comes).
 */
export const playerOnTurn = (g: GroupGame, players: string[] = g.playerIds): string | undefined =>
  players.find(pid => (g.answers[pid]?.length ?? 0) <= currentQuestion(g));
