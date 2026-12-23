import type { FunGameWords } from './board';

// Λέξεις: its words on the menu, and what the owl says about how it is played

export const wordsWords: FunGameWords<'words'> = {
  ready: true,
  icon: '🔤',
  title: 'Λέξεις',
  blurb: 'Φτιάξτε λέξεις από τα ίδια γράμματα.',
  howTo: { text: 'Πάτα γράμματα για να φτιάξεις μια λέξη και μετά «Βάλ\' τη!». Ψάχνετε μαζί, στην ίδια λίστα.' },
  headline: (state, players) => {
    const n = state.found.length;
    const by = players.map(p => ({ p, n: state.found.filter(f => f.by === p.id).length })).filter(x => x.n > 0);
    const words = `Βρήκατε ${n} ${n === 1 ? 'λέξη' : 'λέξεις'}!`;
    return by.length > 1 ? `${words} ${by.map(x => `${x.p.name}: ${x.n}`).join(', ')}` : words;
  },
};
