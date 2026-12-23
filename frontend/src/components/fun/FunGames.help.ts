import type { FunKind } from '@shared/fun/types';
import type { Tour } from '../../help/tour';
import { FUN_WORDS } from './words';

// The owl on the fun games (🎲): the menu, choosing who plays, and each game

export const funMenuTour = (): Tour => ({
  id: 'fun-menu',
  steps: [
    { el: 'fun.running', title: 'Παίζεται τώρα', text: 'Ένα παιχνίδι που άρχισε ήδη. Πάτα το για να παίξεις κι εσύ από αυτή την οθόνη.', side: 'bottom', demo: 'tap' },
    { el: 'fun.menu', title: 'Διάλεξε παιχνίδι', text: 'Παίζετε σε μία οθόνη ή σε δύο, όπως θέλετε.', side: 'top' },
  ],
});

export const funSetupTour = (): Tour => ({
  id: 'fun-setup',
  steps: [
    { el: 'fun.players', title: 'Ποια παιδιά παίζουν;', text: 'Πατήστε τα παιδιά που θα παίξουν.', side: 'bottom', demo: 'tap' },
    { el: 'fun.level', title: 'Πόσο δύσκολο;', text: 'Αρχίστε από το εύκολο και ανεβείτε.', side: 'top' },
    { el: 'fun.start', title: 'Πάμε!', text: 'Πατήστε εδώ και το παιχνίδι ξεκινάει.', side: 'top', demo: 'tap' },
  ],
});

export const funGameTour = (kind: FunKind): Tour => ({
  id: `fun-${kind}`,
  steps: [
    { el: 'fun.board', title: FUN_WORDS[kind].title, ...FUN_WORDS[kind].howTo },
    { el: 'fun.here', title: 'Ποιο παιδί παίζει εδώ;', text: 'Αν παίζετε σε δύο οθόνες, πάτα τη φατσούλα σου στη δική σου.', side: 'bottom' },
    { el: 'fun.again', title: 'Άλλη μία;', text: 'Πάτα εδώ για να παίξετε από την αρχή.', side: 'top', demo: 'tap' },
    { el: 'fun.exit', title: 'Κλείσιμο', text: 'Με το ✕ φεύγεις από το παιχνίδι. Το ξαναβρίσκεις στο κουμπί με το ζάρι.', side: 'bottom', say: 'Κλείσιμο. Με το Χ φεύγεις από το παιχνίδι. Το ξαναβρίσκεις στο κουμπί με το ζάρι.' },
  ],
});
