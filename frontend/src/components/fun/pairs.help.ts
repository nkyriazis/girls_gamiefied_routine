import type { FunGameWords } from './board';

// Ζευγάρια: its words on the menu, and what the owl says about how it is played

export const pairsWords: FunGameWords<'pairs'> = {
  ready: true,
  icon: '🃏',
  title: 'Ζευγάρια',
  blurb: 'Βρείτε τις ίδιες κάρτες.',
  howTo: { text: 'Γύρνα δύο κάρτες. Αν έχουν την ίδια εικόνα, είναι δικές σου και παίζεις ξανά!' },
  headline: (state, players) => {
    if (state.order.length < 2) return `Τα βρήκες όλα! ${Math.ceil(state.flips / 2)} κινήσεις`;
    const score = (id: string) => state.found.filter(f => f === id).length / 2;
    const best = Math.max(...state.order.map(score));
    const top = state.order.filter(id => score(id) === best);
    if (top.length > 1) return 'Ισοπαλία! Μπράβο και στους δύο!';
    return `Μπράβο ${players.find(p => p.id === top[0])?.name ?? ''}!`;
  },
};
