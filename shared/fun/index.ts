import type { FunKind, FunRules, FunStates } from './types';
import { boxesRules } from './boxes';
import { drawRules } from './draw';
import { echoRules } from './echo';
import { mazeRules } from './maze';
import { pairsRules } from './pairs';
import { wordsRules } from './words';

// Every fun game's rules, by kind. A new game: its file here, its state in FunStates (types.ts), its board and
// words in frontend/src/components/fun.
export const FUN_RULES: { [K in FunKind]: FunRules<FunStates[K]> } = {
  pairs: pairsRules, maze: mazeRules, draw: drawRules, echo: echoRules, boxes: boxesRules, words: wordsRules,
};
export const FUN_KINDS = Object.keys(FUN_RULES) as FunKind[];
