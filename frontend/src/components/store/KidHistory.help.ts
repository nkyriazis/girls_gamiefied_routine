import type { Tour } from '../../help/tour';

// The owl on a kid's history (the «📋» popup of her own screen).
export const activityTour = (userId: string): Tour => ({
  id: 'store-activity',
  user: userId,
  steps: [
    { el: 'activity.list', title: 'Τι έγινε με τα αστέρια σου', text: '⏳ περιμένει να το εγκρίνει ένας γονιός, ✅ το πήρες. Ένα δώρο που έστειλες μπορείς να το ακυρώσεις όσο περιμένει.', side: 'right',
      say: 'Τι έγινε με τα αστέρια σου. Η κλεψύδρα λέει ότι περιμένει να το εγκρίνει ένας γονιός, και το πράσινο τικ ότι το πήρες. Ένα δώρο που έστειλες μπορείς να το ακυρώσεις όσο περιμένει.' },
  ],
});
