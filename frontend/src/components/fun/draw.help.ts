import type { FunGameWords } from './board';

// Ζωγραφιές: its words on the menu, and what the owl says about how it is played

export const drawWords: FunGameWords<'draw'> = {
  ready: false,
  icon: '🎨',
  title: 'Ζωγραφιές',
  blurb: 'Ένα παιδί ζωγραφίζει, τα άλλα μαντεύουν.',
  howTo: { text: 'Ένα παιδί ζωγραφίζει, τα άλλα μαντεύουν.' },
  headline: () => 'Τέλος παιχνιδιού!',
};
