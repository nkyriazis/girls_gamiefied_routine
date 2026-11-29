import type { Chore, ChoreInstance, ChoreKind } from '@shared/types';
import { capital, choreNamed, KIND_NOUNS, kindOf } from '../../../shared/choreKinds.ts'; // relative, so node --test runs it too

// The two kinds of chore (GLOSSARY.md): a chore, a job around the house (🧹), and an achievement, something
// done outside the app (🌟). Each has its own side button and drawer on the kids' screen; both are reported
// done and paid when a parent confirms. Their nouns, and kindOf, are shared/choreKinds.ts's: the server names
// an item in its warnings with the same ones.

export { choreNamed, kindOf };

/** The ones still open, which a side button's badge counts: on offer, taken, or waiting for a parent. */
const OPEN: ChoreInstance['status'][] = ['available', 'claimed', 'attempted'];

/** How many of a kind are open now. An instance whose chore is gone from the config counts for neither. */
export function openCount(kind: ChoreKind, instances: Pick<ChoreInstance, 'choreId' | 'status'>[], chores: Pick<Chore, 'id' | 'kind'>[]): number {
  return instances.filter(i => {
    const chore = chores.find(c => c.id === i.choreId);
    return OPEN.includes(i.status) && !!chore && kindOf(chore) === kind;
  }).length;
}

const CHORE = KIND_NOUNS.chore, ACHIEVEMENT = KIND_NOUNS.achievement;

/**
 * What each kind is called, on the kids' screens and the parents' page (GLOSSARY.md: Chore «δουλειά», 🧹;
 * Achievement «επιτυχία», 🌟). The drawer, the parents' inbox card and the chores list take their words from
 * here only, so «Έξτρα» (the extra problems' word) can't come back for an achievement (choreKinds.test.ts).
 */
export const KIND_WORDS = {
  chore: {
    one: capital(CHORE.one), // the inbox card's kind, a row of the list
    many: capital(CHORE.many),
    title: `🧹 ${capital(CHORE.many)}`, // the drawer
    empty: 'Δεν υπάρχουν διαθέσιμες δουλειές αυτή τη στιγμή.',
    emptyHint: 'Νέες δουλειές εμφανίζονται σύμφωνα με το πρόγραμμα!',
    claim: 'Ποιο παιδί το αναλαμβάνει;',
    claimed: 'Σε εξέλιξη', // the card's status once a kid took it
    done: (name: string) => `${name}: Το έκανα! ✓`,
    option: 'Δουλειά του σπιτιού', // «Είδος» in the parents' form
    rejected: `${capital(CHORE.the)} απορρίφθηκε`, // the parent's toast
  },
  achievement: {
    one: capital(ACHIEVEMENT.one),
    many: capital(ACHIEVEMENT.many),
    title: `🌟 ${capital(ACHIEVEMENT.many)}`,
    empty: 'Δεν υπάρχουν επιτυχίες τώρα.',
    emptyHint: 'Κοίτα ξανά αργότερα!', // the owl's line for an empty drawer
    claim: 'Ποιο παιδί το πέτυχε;',
    claimed: 'Αναφέρθηκε',
    done: (name: string) => `${name}: Το πέτυχα! 🎉`,
    option: 'Επιτυχία (σχολείο, έξω)',
    rejected: `${capital(ACHIEVEMENT.the)} απορρίφθηκε`,
  },
} satisfies Record<ChoreKind, Record<string, string | ((name: string) => string)>>;

/** The parents' list of both kinds (Ρυθμίσεις). */
export const CHORES_LIST = {
  title: `${capital(CHORE.many)} & ${ACHIEVEMENT.many}`,
  empty: `Δεν υπάρχουν ${CHORE.many} ούτε ${ACHIEVEMENT.many}. Πρόσθεσε μία και τα παιδιά θα τη βλέπουν στην ώρα της.`,
  add: 'Νέα δουλειά',
};

/** What waits for a parent in Σήμερα, in its empty state: both kinds, named. */
export const INBOX_EMPTY = `Τίποτα δεν περιμένει. Οι αγορές, τα δώρα αστεριών, ${CHORE.theMany} και ${ACHIEVEMENT.theMany} των παιδιών θα εμφανιστούν εδώ.`;
