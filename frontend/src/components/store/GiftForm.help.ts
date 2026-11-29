import type { Tour } from '../../help/tour';

// The owl on the gift form (the «🎁» popup of her own screen).
export const giftTour = (userId: string): Tour => ({
  id: 'store-gift',
  user: userId,
  steps: [
    { el: 'gift.to', title: 'Σε ποιο παιδί;', text: 'Διάλεξε σε ποιο παιδί θα δώσεις αστέρια.', side: 'bottom' },
    { el: 'gift.amount', title: 'Πόσα;', text: 'Με το − και το + διαλέγεις πόσα. Δεν μπορείς να δώσεις περισσότερα από όσα έχεις.', side: 'bottom', say: 'Πόσα; Με το μείον και το συν διαλέγεις πόσα. Δεν μπορείς να δώσεις περισσότερα από όσα έχεις.' },
    { el: 'gift.send', title: 'Στείλ’ τα!', text: 'Τα αστέρια φεύγουν όταν το εγκρίνει ένας γονιός.', side: 'top', demo: 'tap' },
  ],
});
