import type { FunGameWords } from './board';

// Λαβύρινθος: its words on the menu, and what the owl says about how it is played

export const mazeWords: FunGameWords<'maze'> = {
  ready: true,
  icon: '🌀',
  title: 'Λαβύρινθος',
  blurb: 'Ένα πλασματάκι, δύο παιδιά, κάθε παιδί τα δικά του βελάκια.',
  howTo: {
    text: 'Κάθε παιδί έχει δικά του βελάκια και το πλασματάκι τρέχει μέχρι να βρει τοίχο ή στροφή. Μαζέψτε όλα τα φρούτα και πηγαίνετε μαζί στην πόρτα!',
  },
  headline: (state) => `Το καταφέρατε μαζί, με ${state.moves} κινήσεις!`,
};
