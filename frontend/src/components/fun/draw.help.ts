import type { FunGameWords } from './board';

// Ζωγραφιές: its words on the menu, and what the owl says about how it is played

export const drawWords: FunGameWords<'draw'> = {
  ready: true,
  icon: '🎨',
  title: 'Ζωγραφιές',
  blurb: 'Ένα παιδί ζωγραφίζει μια λέξη, τα άλλα μαντεύουν.',
  howTo: { text: 'Ένα παιδί διαλέγει μια λέξη και τη ζωγραφίζει με το δάχτυλο. Τα άλλα βρίσκουν ποια είναι ανάμεσα σε έξι.' },
  headline: state => `Βρήκατε ${state.found} από ${state.rounds} λέξεις!`,
};
