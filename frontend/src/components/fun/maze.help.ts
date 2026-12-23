import type { FunGameWords } from './board';

// Λαβύρινθος: its words on the menu, and what the owl says about how it is played

export const mazeWords: FunGameWords<'maze'> = {
  ready: false,
  icon: '🌀',
  title: 'Λαβύρινθος',
  blurb: 'Βγείτε από τον λαβύρινθο μαζί.',
  howTo: { text: 'Βγείτε από τον λαβύρινθο μαζί.' },
  headline: () => 'Τέλος παιχνιδιού!',
};
