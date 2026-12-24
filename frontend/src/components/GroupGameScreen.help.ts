import type { Exercise } from '@shared/types';
import type { Tour } from '../help/tour';
import { answerSteps } from './exercises/answers.help';

// The owl in the group game: whose turn it is, and how to answer this question.

// A new edition whenever a step's words change, so the owl offers it again (#146: the ✕ is «Κλείσιμο»)
export const gameTour = (type: Exercise['type'] | undefined): Tour => ({
  id: `game-${type ?? 'question'}-2`,
  steps: [
    { el: 'game.turn', title: 'Ποιο παιδί παίζει;', text: 'Φωτίζεται το παιδί που απαντάει τώρα. Παίζετε με τη σειρά.', side: 'bottom' },
    { el: 'game.progress', title: 'Γύροι', text: 'Σε ποιο γύρο και σε ποια ερώτηση είστε.', side: 'bottom' },
    { el: 'game.question', title: 'Η ερώτηση', text: 'Διάβασέ την προσεκτικά.', side: 'right' },
    { el: 'game.answer', title: 'Η απάντηση', text: 'Εδώ απαντάει το παιδί που έχει σειρά. Σωστή απάντηση, αστέρια!', side: 'left' },
    ...answerSteps(type),
    { el: 'game.exit', title: 'Κλείσιμο', text: 'Με το ✕ σταματάει το παιχνίδι για όλα τα παιδιά.', side: 'bottom', say: 'Κλείσιμο. Με το Χ σταματάει το παιχνίδι για όλα τα παιδιά.' },
  ],
});

// On her own device while another kid plays (#181): what she can't press isn't explained, only who is playing and
// that her turn comes
export const gameWaitTour = (): Tour => ({
  id: 'game-wait',
  steps: [
    { el: 'game.turn', title: 'Ποιο παιδί παίζει;', text: 'Φωτίζεται το παιδί που απαντάει τώρα.', side: 'bottom' },
    { el: 'game.waiting', title: 'Η σειρά σου', text: 'Εδώ γράφει το όνομα του παιδιού που παίζει. Όταν έρθει η σειρά σου, θα ακούσεις έναν ήχο και θα απαντήσεις.', side: 'top' },
    { el: 'game.question', title: 'Η ερώτηση', text: 'Μπορείς να τη διαβάσεις όσο περιμένεις.', side: 'right' },
  ],
});

export const gameResultsTour = (): Tour => ({
  id: 'game-results',
  steps: [
    { el: 'game.scores', title: 'Τα αποτελέσματα', text: 'Πόσα αστέρια κέρδισε κάθε παιδί. Μπαίνουν κατευθείαν στα αστέρια σας!', side: 'bottom' },
    { el: 'game.finish', title: 'Τέλος', text: 'Πατήστε εδώ για να γυρίσετε στην αρχική οθόνη.', side: 'top', demo: 'tap' },
  ],
});
