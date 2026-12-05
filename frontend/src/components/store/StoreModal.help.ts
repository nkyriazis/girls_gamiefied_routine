import type { HelpStep, Tour } from '../../help/tour';
import { EXTRA, RETRY, REVISION, editionId } from '../ExercisesDrawer.help';

// The owl on a kid's own screen (from her avatar). Its popups have their own tours, beside them.

// The «📖 Μαθήματα» button, on screen only with lessons of her class (#165): the `library` edition, which explains it
const LIBRARY: HelpStep = {
  el: 'store.lessons', title: 'Μαθήματα', text: 'Εδώ βρίσκεις τα μαθήματα για διάβασμα και τα τεστ τους.', side: 'bottom', demo: 'tap',
};

// With a revision card, a retry, or an extra problem she left, on screen: its own edition (see REVISION, RETRY, EXTRA)
export const storeTour = (userId: string, revision = false, extra = false, retry = false, library = false): Tour => ({
  // store-2 (#146): its exercises', gift's and history's bubbles name them as the screen does now
  id: editionId('store-2', revision, extra, retry, library),
  user: userId,
  steps: [
    { el: 'store.balance', title: 'Τα αστέρια σου', text: 'Τόσα αστέρια έχεις μαζέψει.', side: 'bottom' },
    { el: 'store.earn', title: 'Ασκήσεις', text: 'Οι ασκήσεις σου για σήμερα. Πάτα μία για να ξεκινήσεις.', side: 'right' },
    ...(revision ? [REVISION] : []),
    ...(retry ? [RETRY] : []),
    ...(extra ? [EXTRA] : []),
    { el: 'exercises.more', title: 'Κι άλλο πρόβλημα', text: 'Τελείωσες τις σημερινές; Εδώ ζητάς κι άλλο πρόβλημα, για κι άλλα αστέρια. Αν κλείσεις ένα στη μέση, μένει εδώ για μετά.', side: 'top', demo: 'tap' },
    { el: 'store.rewards', title: 'Ανταμοιβές', text: 'Πάτα μια ανταμοιβή και μετά «Ναι» για να την πάρεις με τα αστέρια σου. Οι γκρίζες θέλουν περισσότερα αστέρια.', side: 'left' },
    ...(library ? [LIBRARY] : []),
    { el: 'store.gift', title: 'Δώρο αστεριών', text: 'Μπορείς να χαρίσεις αστέρια σε ένα άλλο παιδί. Ένας γονιός το εγκρίνει.', side: 'bottom' },
    { el: 'store.history', title: 'Ιστορικό', text: 'Τι αγόρασες, τι δώρα αστεριών έστειλες και πήρες, και τι περιμένει γονιό.', side: 'bottom' },
    { el: 'store.close', title: 'Κλείσιμο', text: 'Από εδώ γυρνάς στην αρχική οθόνη.', side: 'top' },
  ],
});
