import type { FunGameOfKind, FunKind, FunStates } from '@shared/fun/types';
import type { User } from '@shared/types';

/** What FunGameScreen hands a game's board. The board fills its parent, a size container (use cqw/cqh/cqmin). */
export interface FunBoardProps<K extends FunKind> {
  game: FunGameOfKind<K>;
  /** The game's kids who are still in the config, in turn order */
  players: User[];
  /** Who plays on this screen: everyone when the game is on one screen, one kid when each has her own */
  here: string[];
  /** Sends a kid's move; resolves to whether the server played it. The new state arrives with STATE. Never rejects. */
  move: (userId: string, move: unknown) => Promise<boolean>;
}

export interface FunGameWords<K extends FunKind> {
  /** On the menu only when the game can be played */
  ready: boolean;
  icon: string;
  title: string;
  blurb: string;
  /** The owl on the board: how it is played, in one or two short sentences; `say` when symbols can't be read */
  howTo: { text: string; say?: string };
  /** The line on the end card */
  headline: (state: FunStates[K], players: User[]) => string;
}
