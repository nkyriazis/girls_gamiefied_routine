import { scores } from '@shared/fun/boxes';
import type { FunGameWords } from './board';

// Κουτάκια: its words on the menu, and what the owl says about how it is played

export const boxesWords: FunGameWords<'boxes'> = {
  ready: true,
  icon: '🟦',
  title: 'Κουτάκια',
  blurb: 'Κλείστε τα περισσότερα κουτάκια.',
  howTo: { text: 'Πάτα κοντά σε μια γραμμή και σήκωσε το δάχτυλο για να τη ζωγραφίσεις. Όποιο παιδί κλείσει κουτάκι, το κάνει δικό του και παίζει ξανά.' },
  headline: (state, players) => {
    const sc = scores(state);
    const top = Math.max(...sc);
    const best = state.ids.filter((_, i) => sc[i] === top);
    const names = best.map(id => players.find(p => p.id === id)?.name).filter(Boolean);
    if (best.length > 1 || names.length === 0) return 'Ισοπαλία! Μπράβο σε όλα τα παιδιά!';
    return `Τα περισσότερα κουτάκια: ${names[0]}! Μπράβο σε όλα τα παιδιά!`;
  },
};
