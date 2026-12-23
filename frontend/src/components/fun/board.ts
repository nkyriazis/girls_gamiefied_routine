import type { FunGameOfKind, FunKind, FunStates } from '@shared/fun/types';
import type { User } from '@shared/types';

import type React from 'react';
import type { Delivery } from './delivery';

interface BoardBase<K extends FunKind> {
  game: FunGameOfKind<K>;
  /** The game's kids who are still in the config, in turn order */
  players: User[];
  /** Sends a kid's move; resolves to whether the server played it. The new state arrives with STATE. Never rejects. */
  move: (userId: string, move: unknown) => Promise<boolean>;
}

/** One screen for 2 or more kids: everything every kid needs is on it. The board fills its parent, a size container (cqw/cqh/cqmin). */
export interface SharedBoardProps<K extends FunKind> extends BoardBase<K> {
  kids: User[];
}

/** This screen is one kid's; `others` play elsewhere (none when she plays alone). */
export interface OwnBoardProps<K extends FunKind> extends BoardBase<K> {
  kid: User;
  others: User[];
}

/** What a game's shared part takes: the game and the delivery, whichever it is */
export interface InnerBoardProps<K extends FunKind> extends BoardBase<K> {
  delivery: Delivery;
}

/** A game is delivered both ways: it does not compile without either */
export interface FunBoard<K extends FunKind> {
  shared: React.FC<SharedBoardProps<K>>;
  own: React.FC<OwnBoardProps<K>>;
}

export interface FunGameWords<K extends FunKind> {
  /** On the menu only when the game can be played */
  ready: boolean;
  title: string;
  blurb: string;
  /** The owl on the board: how it is played, in one or two short sentences; `say` when symbols can't be read */
  howTo: { text: string; say?: string };
  /** The line on the end card */
  headline: (state: FunStates[K], players: User[]) => string;
}
