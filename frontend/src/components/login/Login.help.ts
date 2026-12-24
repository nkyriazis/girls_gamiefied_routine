import type { Tour } from '../../help/tour';

// The owl on the login screen (#181): quiet (it only wiggles), because a kid who wants to get in has no time
// for it. Every kid says the same words.
export const loginTour = (): Tour => ({
  id: 'login',
  quiet: true,
  steps: [
    { el: 'login.kids', title: 'Ποιο παιδί είσαι;', text: 'Πάτα τη φατσούλα σου.', side: 'bottom', demo: 'tap' },
    { el: 'login.keypad', title: 'Το PIN σου', text: 'Βάλε τα τέσσερα νούμερα. Αν κάνεις λάθος, δοκίμασε ξανά.', side: 'left',
      say: 'Βάλε τα τέσσερα νούμερά σου. Αν κάνεις λάθος, δοκίμασε ξανά.' },
    { el: 'login.all', title: 'Όλα τα παιδιά', text: 'Αυτό το κουμπί είναι για τους γονείς.', side: 'top' },
  ],
});
