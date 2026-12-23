import type { User } from '@shared/types';

/** How a game reaches this screen: one screen for several kids, or one kid's own */
export type Delivery = { kind: 'shared'; kids: User[] } | { kind: 'own'; kid: User; others: User[] };

/**
 * `mine` is the kid who said this screen is hers (or null: everyone). One player is always her own screen. A kid who
 * is no longer a player counts as nobody: the screen is shared, or the first left.
 */
export function deliveryOf(players: User[], mine: string | null): Delivery {
  const kid = players.find(p => p.id === mine);
  if (kid) return { kind: 'own', kid, others: players.filter(p => p !== kid) };
  if (players.length === 1) return { kind: 'own', kid: players[0], others: [] };
  return { kind: 'shared', kids: players };
}

/** The kids who act on this screen */
export const actingKids = (d: Delivery): User[] => (d.kind === 'shared' ? d.kids : [d.kid]);
export const actingIds = (d: Delivery): string[] => actingKids(d).map(k => k.id);
export const actsHere = (d: Delivery, id: string): boolean => (d.kind === 'shared' ? d.kids.some(k => k.id === id) : d.kid.id === id);
