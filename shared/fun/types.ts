// The fun games (🎲, GLOSSARY.md: Fun game): what every game's rules look like. The server holds a game and is the
// only one that plays a move on it (backend/src/funGames.ts); every kids' screen draws the same STATE, so a game is
// played on one screen or on several alike. Fun games pay no stars.
//
// Each game is one file beside this one, its rules pure functions with type imports only, so the backend
// (CommonJS), Vite and plain Node tests can all load it.
import type { BoxesState } from './boxes';
import type { DrawState } from './draw';
import type { EchoState } from './echo';
import type { MazeState } from './maze';
import type { PairsState } from './pairs';
import type { WordsState } from './words';

export interface FunStates {
  pairs: PairsState;
  maze: MazeState;
  draw: DrawState;
  echo: EchoState;
  boxes: BoxesState;
  words: WordsState;
}
export type FunKind = keyof FunStates;
export type FunLevel = 1 | 2 | 3;

/** A kid in a game, as the rules see her: her grade is for a head start, never shown */
export interface FunPlayer { id: string; grade?: number }

/** A number in [0, 1), Math.random's or a test's */
export type Random = () => number;

export interface FunRules<S> {
  /** How many kids can play it */
  players: { min: number; max: number };
  start(players: FunPlayer[], level: FunLevel, random: Random): S;
  /**
   * The state after `userId`'s move, or null when the move means nothing now (not her turn, taken already, not a
   * move at all: `move` comes off the wire unchecked). Never changes `state`. A move sent twice must be null the second time
   * wherever that can be told, because two screens may send the same one.
   */
  move(state: S, userId: string, move: unknown, random: Random): S | null;
  /** Whether the game has ended */
  over(state: S): boolean;
}

interface FunGameOf<K extends FunKind> {
  id: string;
  kind: K;
  playerIds: string[]; // in turn order
  level: FunLevel;
  state: FunStates[K];
  startedAt: string;
  updatedAt: string; // its last move: a game nobody touches for FUN_IDLE_MINUTES is dropped
  completedAt?: string;
}
/** One fun game on the screens, running or just finished */
export type FunGame = { [K in FunKind]: FunGameOf<K> }[FunKind];
export type FunGameOfKind<K extends FunKind> = Extract<FunGame, { kind: K }>;

/** STATE holds at most this many; one more drops the one touched longest ago */
export const FUN_GAMES_MAX = 4;
export const FUN_IDLE_MINUTES = 30;
/** The kids one fun game can have at all; each game's own range is in its rules */
export const FUN_PLAYERS_MAX = 6;
