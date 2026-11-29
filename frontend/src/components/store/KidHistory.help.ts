import type { Tour } from '../../help/tour';

// The owl on a kid's history (the «📋» popup of her own screen).
export const historyTour = (userId: string): Tour => ({
  id: 'store-history',
  user: userId,
  steps: [
    { el: 'history.list', title: 'Το ιστορικό σου', text: '⏳ περιμένει γονιό, ✅ έγινε. Ένα δώρο αστεριών που έστειλες μπορείς να το ακυρώσεις όσο περιμένει.', side: 'right',
      say: 'Το ιστορικό σου. Η κλεψύδρα λέει ότι περιμένει γονιό, και το πράσινο τικ ότι έγινε. Ένα δώρο αστεριών που έστειλες μπορείς να το ακυρώσεις όσο περιμένει.' },
  ],
});
