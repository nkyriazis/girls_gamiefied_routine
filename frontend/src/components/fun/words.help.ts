import type { FunGameWords } from './board';

// Λέξεις: its words on the menu, and what the owl says about how it is played

export const wordsWords: FunGameWords<'words'> = {
  ready: false,
  icon: '🔤',
  title: 'Λέξεις',
  blurb: 'Βρείτε λέξεις με τα ίδια γράμματα.',
  howTo: { text: 'Βρείτε λέξεις με τα ίδια γράμματα.' },
  headline: () => 'Τέλος παιχνιδιού!',
};
