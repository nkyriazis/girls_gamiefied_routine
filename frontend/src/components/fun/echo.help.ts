import type { FunGameWords } from './board';

// Ηχώ: its words on the menu, and what the owl says about how it is played

export const echoWords: FunGameWords<'echo'> = {
  ready: false,
  icon: '🎵',
  title: 'Ηχώ',
  blurb: 'Θυμηθείτε τη μελωδία που μεγαλώνει.',
  howTo: { text: 'Θυμηθείτε τη μελωδία που μεγαλώνει.' },
  headline: () => 'Τέλος παιχνιδιού!',
};
