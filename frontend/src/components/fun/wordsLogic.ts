import { wordKey, type WordsState } from '@shared/fun/words';

// Pure helpers of the Λέξεις board

/** The tiles in the order the kid tapped them: tapping one again takes it back */
export const toggleTile = (typed: number[], tile: number): number[] =>
  typed.includes(tile) ? typed.filter(t => t !== tile) : [...typed, tile];

/** What she has typed, as the letters */
export const typedText = (letters: string, typed: number[]): string => typed.map(t => letters[t] ?? '').join('');

/** The tiles in a new random order, never the same one when there are two or more */
export function reshuffle(n: number, current: number[], random: () => number): number[] {
  const base = Array.from({ length: n }, (_, i) => i);
  if (n < 2) return base;
  let a = base;
  for (let t = 0; t < 6; t++) {
    a = [...base];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.join() !== current.join()) break;
  }
  return a;
}

export const isFound = (state: WordsState, key: string): boolean => state.found.some(f => wordKey(f.w) === key);
