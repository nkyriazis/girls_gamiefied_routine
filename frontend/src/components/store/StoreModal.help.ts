import type { Tour } from '../../help/tour';
import { EXAMS, EXTRA, LESSONS, RETRY, REVISION, editionId } from '../ExercisesDrawer.help';

// The owl on a kid's own screen (from her avatar). Its two popups have their own tours, beside them.

// With a revision card, a retry, or an extra problem she left, on screen: its own edition (see REVISION, RETRY, EXTRA)
export const storeTour = (userId: string, revision = false, extra = false, retry = false, lessons = false, exams = false): Tour => ({
  // store-2 (#146): its exercises', gift's and history's bubbles name them as the screen does now
  id: editionId('store-2', revision, extra, retry, lessons, exams),
  user: userId,
  steps: [
    { el: 'store.balance', title: 'Τα αστέρια σου', text: 'Τόσα αστέρια έχεις μαζέψει.', side: 'bottom' },
    { el: 'store.earn', title: 'Ασκήσεις', text: 'Οι ασκήσεις σου για σήμερα. Πάτα μία για να ξεκινήσεις.', side: 'right' },
    ...(revision ? [REVISION] : []),
    ...(retry ? [RETRY] : []),
    ...(extra ? [EXTRA] : []),
    { el: 'exercises.more', title: 'Κι άλλο πρόβλημα', text: 'Τελείωσες τις σημερινές; Εδώ ζητάς κι άλλο πρόβλημα, για κι άλλα αστέρια. Αν κλείσεις ένα στη μέση, μένει εδώ για μετά.', side: 'top', demo: 'tap' },
    ...(lessons ? [LESSONS] : []),
    ...(exams ? [EXAMS] : []),
    { el: 'store.rewards', title: 'Ανταμοιβές', text: 'Πάτα μια ανταμοιβή και μετά «Ναι» για να την πάρεις με τα αστέρια σου. Οι γκρίζες θέλουν περισσότερα αστέρια.', side: 'left' },
    { el: 'store.gift', title: 'Δώρο αστεριών', text: 'Μπορείς να χαρίσεις αστέρια σε ένα άλλο παιδί. Ένας γονιός το εγκρίνει.', side: 'bottom' },
    { el: 'store.history', title: 'Ιστορικό', text: 'Τι αγόρασες, τι δώρα αστεριών έστειλες και πήρες, και τι περιμένει γονιό.', side: 'bottom' },
    { el: 'store.close', title: 'Κλείσιμο', text: 'Από εδώ γυρνάς στην αρχική οθόνη.', side: 'top' },
  ],
});
