import type { FunGameWords } from './board';

// Ζευγάρια: its words on the menu, and what the owl says about how it is played

export const pairsWords: FunGameWords<'pairs'> = {
  ready: false,
  icon: '🃏',
  title: 'Ζευγάρια',
  blurb: 'Βρείτε τις ίδιες κάρτες.',
  howTo: { text: 'Βρείτε τις ίδιες κάρτες.' },
  headline: () => 'Τέλος παιχνιδιού!',
};
