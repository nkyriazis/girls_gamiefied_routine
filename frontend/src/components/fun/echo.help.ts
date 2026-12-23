import type { FunGameWords } from './board';

// Ηχώ: its words on the menu, and what the owl says about how it is played

export const echoWords: FunGameWords<'echo'> = {
  ready: true,
  icon: '🎵',
  title: 'Ηχώ',
  blurb: 'Θυμηθείτε τη μελωδία που μεγαλώνει.',
  howTo: { text: 'Άκου τη μελωδία και παίξ’ την ίδια. Μετά πρόσθεσε μία νότα δική σου, και το επόμενο παιδί συνεχίζει!' },
  headline: (state) => state.won
    ? `Τα καταφέρατε! Μελωδία με ${state.best} νότες!`
    : state.best > 0 ? `Φτάσατε σε μελωδία με ${state.best} νότες!` : 'Δοκιμάστε πάλι, θα τα καταφέρετε!',
};
