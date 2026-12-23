import type { GroupGame } from '@shared/types';
import type { View } from './kidView';

// The group game on a kid's own device (#181 part 3): decided here, pure, like kidView.ts. A screen that isn't her
// device (a shared screen, a parent's, the PINs off) is as before: it answers for whoever is on turn.

/** May this screen send an answer now? On her device only when she is on turn; everywhere else always. */
export function mayAnswer(view: View, onTurn: string | undefined): boolean {
  return view.mode !== 'kid' || (onTurn !== undefined && onTurn === view.userId);
}

/** The line about whose turn it is: only on her device, «Η σειρά σου!» or who plays while she waits. */
export function turnLine(view: View, onTurn: string | undefined, nameOnTurn: string | undefined): { text: string; waiting: boolean } | null {
  if (view.mode !== 'kid' || onTurn === undefined) return null;
  if (onTurn === view.userId) return { text: 'Η σειρά σου!', waiting: false };
  return { text: `Τώρα παίζει: ${nameOnTurn ?? '…'}. Περίμενε τη σειρά σου.`, waiting: true };
}

/**
 * Does the turn coming to her sound? Once per turn: when the player on turn changed to her from someone else, never
 * for the first turn the page sees (a page loaded on her turn is silent) and never for another's answers.
 * `before` is the turn as the page last saw it (at load: the turn it found).
 */
export function turnSoundDue(view: View, before: string | undefined, now: string | undefined): boolean {
  return view.mode === 'kid' && now === view.userId && before !== undefined && before !== now;
}

// A finished game's results, taken off her device only («Επιστροφή στο Ταμπλό» there): the game ids, remembered in
// localStorage, the newest last, at most KEEP of them. Storage that fails (private mode, full) only means the
// results come back at the next load.
const KEY = 'groupGameResultsHidden';
const KEEP = 20;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadHiddenResults(storage?: Store): string[] {
  try {
    const list: unknown = JSON.parse((storage ?? localStorage).getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string').slice(-KEEP) : [];
  } catch { return []; }
}

/** The list with `gameId` added (newest last, bounded), written to storage if it lets us. */
export function hideResults(list: string[], gameId: string, storage?: Store): string[] {
  const next = [...list.filter(id => id !== gameId), gameId].slice(-KEEP);
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(next)); } catch { /* it lasts until the page reloads */ }
  return next;
}

/** Is this game off this screen? Only a finished game on her own device, one she took off. */
export function resultsHidden(view: View, game: Pick<GroupGame, 'id' | 'completedAt'>, hidden: string[]): boolean {
  return view.mode === 'kid' && !!game.completedAt && hidden.includes(game.id);
}

/** What «Επιστροφή στο Ταμπλό» does: on her device it takes the results off that device only, elsewhere it closes them for all. */
export function backToBoard(view: View): 'hide-here' | 'close-for-all' {
  return view.mode === 'kid' ? 'hide-here' : 'close-for-all';
}
