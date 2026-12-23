import type { FunGameWords } from './board';

// Κουτάκια: its words on the menu, and what the owl says about how it is played

export const boxesWords: FunGameWords<'boxes'> = {
  ready: false,
  icon: '🟦',
  title: 'Κουτάκια',
  blurb: 'Κλείστε τα περισσότερα κουτάκια.',
  howTo: { text: 'Κλείστε τα περισσότερα κουτάκια.' },
  headline: () => 'Τέλος παιχνιδιού!',
};
