// The fun games (🎲, GLOSSARY.md: Fun game): the server holds each one and plays the moves on it by its rules
// (shared/fun); the screens only draw STATE and send moves. They pay nothing and leave no history: a game is a row of
// fun_games while it is on the screens, not in the state snapshot, like a routine run's place (#98).
import { randomUUID } from 'crypto';
import { FUN_RULES } from '../../shared/fun';
import {
  FUN_GAMES_MAX, FUN_IDLE_MINUTES, type FunGame, type FunKind, type FunLevel, type FunPlayer, type FunRules, type FunStates
} from '../../shared/fun/types';
import { config } from './config';
import { logAction, store } from './db';

type AnyState = FunStates[FunKind];
const rulesOf = (kind: FunKind) => FUN_RULES[kind] as FunRules<AnyState>;

/** The kids as the rules see them. Throws on one who is not in the config. */
function playersOf(ids: string[]): FunPlayer[] {
  return ids.map(id => {
    const kid = config().users.find(u => u.id === id);
    if (!kid) throw new Error(`Δεν βρέθηκε το παιδί ${id}`);
    return { id, grade: kid.grade };
  });
}

/** What STATE carries: every game kept, the one touched last first */
export const funGamesOnScreen = (): FunGame[] =>
  store.funGames.all().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export function startFunGame(kind: FunKind, playerIds: string[], level: FunLevel): FunGame {
  const rules = rulesOf(kind);
  if (playerIds.length < rules.players.min || playerIds.length > rules.players.max) {
    throw new Error(`Αυτό το παιχνίδι παίζεται με ${rules.players.min} έως ${rules.players.max} παιδιά`);
  }
  const now = new Date().toISOString();
  const game = {
    id: randomUUID(), kind, playerIds, level, state: rules.start(playersOf(playerIds), level, Math.random), startedAt: now, updatedAt: now
  } as FunGame;
  store.transaction(() => {
    for (const old of funGamesOnScreen().slice(FUN_GAMES_MAX - 1)) store.funGames.deleteWhere('id = ?', old.id);
    store.funGames.put(game);
    logAction('FUN_GAME_START', { gameId: game.id, kind, playerIds, level });
  });
  return game;
}

/** Plays a kid's move. False: it means nothing now (a repeat, not her turn, the game is over or gone), and nothing changed. */
export function moveFunGame(id: string, userId: string, move: unknown): boolean {
  return store.transaction(() => {
    const game = store.funGames.get(id);
    if (!game || game.completedAt || !game.playerIds.includes(userId)) return false;
    const rules = rulesOf(game.kind);
    const state = rules.move(game.state, userId, move, Math.random);
    if (!state) return false;
    const now = new Date().toISOString();
    const over = rules.over(state);
    store.funGames.put({ ...game, state, updatedAt: now, ...(over ? { completedAt: now } : {}) } as FunGame);
    if (over) logAction('FUN_GAME_COMPLETE', { gameId: id, kind: game.kind });
    return true;
  });
}

/** «Πάλι!»: a finished game starts over under the same id, so every screen showing it follows. A running one stays as it is. */
export function restartFunGame(id: string): boolean {
  return store.transaction(() => {
    const game = store.funGames.get(id);
    if (!game?.completedAt) return false;
    const now = new Date().toISOString();
    const { completedAt: _, ...rest } = game;
    // The kid who went second starts now
    const playerIds = [...game.playerIds.slice(1), game.playerIds[0]].filter(id => config().users.some(u => u.id === id));
    if (playerIds.length < rulesOf(game.kind).players.min) return false;
    store.funGames.put({
      ...rest, playerIds, state: rulesOf(game.kind).start(playersOf(playerIds), game.level, Math.random), startedAt: now, updatedAt: now
    } as FunGame);
    logAction('FUN_GAME_START', { gameId: id, kind: game.kind, playerIds, level: game.level, again: true });
    return true;
  });
}

/** Takes a finished game off every screen. A running one only when asked to `stop` it (🎲's ✕): other screens may be playing it. */
export const closeFunGame = (id: string, stop = false): boolean =>
  store.funGames.deleteWhere(stop ? 'id = ?' : 'id = ? AND completedAt IS NOT NULL', id) > 0;

/** Every minute, and at startup: the games nobody touched for a while go */
export const dropIdleFunGames = (now = new Date()): number =>
  store.funGames.deleteWhere('updatedAt < ?', new Date(now.getTime() - FUN_IDLE_MINUTES * 60_000).toISOString());
