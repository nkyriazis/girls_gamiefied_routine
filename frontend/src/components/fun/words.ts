import type { FunKind } from '@shared/fun/types';
import type { FunGameWords } from './board';
import { boxesWords } from './boxes.help';
import { drawWords } from './draw.help';
import { echoWords } from './echo.help';
import { mazeWords } from './maze.help';
import { pairsWords } from './pairs.help';
import { wordsWords } from './words.help';

// Every fun game's words, in the menu's order
export const FUN_WORDS: { [K in FunKind]: FunGameWords<K> } = {
  pairs: pairsWords, maze: mazeWords, draw: drawWords, echo: echoWords, boxes: boxesWords, words: wordsWords,
};
export const READY_KINDS = (Object.keys(FUN_WORDS) as FunKind[]).filter(k => FUN_WORDS[k].ready);
