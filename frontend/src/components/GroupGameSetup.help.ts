import type { Tour } from '../help/tour';

// The owl on the group game's setup. A new edition whenever a step's words change (#146: a category is a
// «κατηγορία», never a «μάθημα», which is a lesson's)

export const gameSetupTour = (): Tour => ({
  id: 'game-setup-2',
  steps: [
    { el: 'game.players', title: 'Ποια παιδιά παίζουν;', text: 'Πατήστε τα παιδιά που θα παίξουν μαζί.', side: 'bottom', demo: 'tap' },
    { el: 'game.categories', title: 'Τι θα παίξετε;', text: 'Διαλέξτε κατηγορίες: Μαθηματικά, Γλώσσα…', side: 'bottom' },
    { el: 'game.length', title: 'Πόσο θα κρατήσει;', text: 'Πόσοι γύροι και πόσες ερωτήσεις σε κάθε γύρο.', side: 'top' },
    { el: 'game.start', title: 'Πάμε!', text: 'Όταν είναι όλα έτοιμα, πατήστε εδώ.', side: 'top', demo: 'tap' },
  ],
});
