import type { FunKind } from '@shared/fun/types';
import type { FunBoard } from './board';
import { BoxesOwn, BoxesShared } from './BoxesGame';
import { DrawOwn, DrawShared } from './DrawGame';
import { EchoOwn, EchoShared } from './EchoGame';
import { MazeOwn, MazeShared } from './MazeGame';
import { PairsOwn, PairsShared } from './PairsGame';
import { WordsOwn, WordsShared } from './WordsGame';

/** Every fun game's boards, one for each way it is delivered: a game with either missing does not compile */
export const FUN_BOARDS: { [K in FunKind]: FunBoard<K> } = {
  pairs: { shared: PairsShared, own: PairsOwn },
  maze: { shared: MazeShared, own: MazeOwn },
  draw: { shared: DrawShared, own: DrawOwn },
  echo: { shared: EchoShared, own: EchoOwn },
  boxes: { shared: BoxesShared, own: BoxesOwn },
  words: { shared: WordsShared, own: WordsOwn },
};
