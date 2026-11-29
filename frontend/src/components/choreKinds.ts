import type { Chore, ChoreInstance, ChoreKind } from '@shared/types';

// The two kinds of chore (GLOSSARY.md): a chore, a job around the house (🧹), and an achievement, something
// done outside the app (🌟). Each has its own side button and drawer on the kids' screen; both are reported
// done and paid when a parent confirms.

/** A chore's kind: a chore unless it says otherwise. */
export const kindOf = (chore: Pick<Chore, 'kind'>): ChoreKind => chore.kind ?? 'chore';

/** The ones still open, which a side button's badge counts: on offer, taken, or waiting for a parent. */
const OPEN: ChoreInstance['status'][] = ['available', 'claimed', 'attempted'];

/** How many of a kind are open now. An instance whose chore is gone from the config counts for neither. */
export function openCount(kind: ChoreKind, instances: Pick<ChoreInstance, 'choreId' | 'status'>[], chores: Pick<Chore, 'id' | 'kind'>[]): number {
  return instances.filter(i => {
    const chore = chores.find(c => c.id === i.choreId);
    return OPEN.includes(i.status) && !!chore && kindOf(chore) === kind;
  }).length;
}
