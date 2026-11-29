import type { ChoreKind } from '@shared/types';
import type { HelpStep, Tour } from '../help/tour';

// The owl in the chores drawer, and in the achievements one (the same drawer, choreKinds.ts). Each says the
// words of its own cards: a chore is taken, then done; an achievement is already done, and she says so.

const EMPTY: HelpStep = { el: 'chores.empty', title: 'Τίποτα ακόμα', text: 'Δεν υπάρχει κάτι τώρα. Κοίτα ξανά αργότερα!', side: 'left' };

const STEPS: Record<ChoreKind, HelpStep[]> = {
  chore: [
    { el: 'chores.card', title: 'Μια δουλειά', text: 'Εδώ βλέπεις πόσα αστέρια δίνει και πόσος χρόνος μένει.', side: 'left' },
    { el: 'chores.claim', title: 'Ποιο παιδί θα την κάνει;', text: 'Πάτα το όνομά σου για να την αναλάβεις.', side: 'left', demo: 'tap' },
    { el: 'chores.done', title: 'Την έκανα!', text: 'Όταν την τελειώσεις, πάτα εδώ. Ένας γονιός θα το δει και θα σου δώσει τα αστέρια.', side: 'left', demo: 'tap' },
    { el: 'chores.waiting', title: 'Περιμένει γονιό', text: 'Την έκανες! Τώρα ένας γονιός πρέπει να την επιβεβαιώσει για να πάρεις τα αστέρια.', side: 'left' },
    EMPTY,
  ],
  achievement: [
    { el: 'chores.card', title: 'Μια επιτυχία', text: 'Εδώ βλέπεις πόσα αστέρια δίνει και πόσος χρόνος μένει.', side: 'left' },
    { el: 'chores.claim', title: 'Ποιο παιδί το πέτυχε;', text: 'Πάτα το όνομά σου, αν το πέτυχες εσύ.', side: 'left', demo: 'tap' },
    { el: 'chores.done', title: 'Το πέτυχα!', text: 'Πάτα εδώ. Ένας γονιός θα το δει και θα σου δώσει τα αστέρια.', side: 'left', demo: 'tap' },
    { el: 'chores.waiting', title: 'Περιμένει γονιό', text: 'Το πέτυχες! Τώρα ένας γονιός πρέπει να το επιβεβαιώσει για να πάρεις τα αστέρια.', side: 'left' },
    EMPTY,
  ],
};

export const choresTour = (kind: ChoreKind): Tour => ({
  id: kind === 'achievement' ? 'achievements' : 'chores',
  steps: STEPS[kind],
});
