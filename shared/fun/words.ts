import type { FunLevel, FunPlayer, FunRules, Random } from './types';

// Λέξεις (🔤): words from the letters of one base word. Everyone hunts at once on one shared list, no turns.
// The puzzles are written by hand below (no dictionary at runtime); backend/test/funGames-words.test.ts proves that
// every word can be made from its base's letters.

export interface WordsPuzzle { level: FunLevel; base: string; words: string[] }

/** The words kids know, per base word, in their dictionary spelling. Level = how long the base is: 7, 8, 9 letters. */
export const WORD_PUZZLES: WordsPuzzle[] = [
  // Level 1: 7 letters
  { level: 1, base: 'τραπέζι', words: ['τραπέζι', 'πέτρα', 'ζάρι', 'τρία', 'αέρι', 'άρτι', 'πέρα', 'περί', 'ρίζα', 'πάρε', 'επί', 'πάρτι', 'πρίζα', 'πίτα', 'πάτε', 'επτά', 'ιερά', 'είπα', 'πετά'] },
  { level: 1, base: 'μέλισσα', words: ['μέλισσα', 'μέλι', 'μέλια', 'μέσα', 'σέλα', 'ελιά', 'λίμα', 'μισά', 'ίσα', 'μίλα', 'μία', 'έλα', 'άσε', 'σάλι', 'μας', 'σας', 'εμάς', 'εσάς', 'μιλάς', 'λεία'] },
  { level: 1, base: 'μπαλόνι', words: ['μπαλόνι', 'μπάνιο', 'πιάνο', 'πλάνο', 'πάλι', 'πανί', 'μόνα', 'όλα', 'μπολ', 'μπόι', 'λίμα', 'όπλα', 'πλοία', 'παλιό', 'πιο', 'πια', 'από', 'απλό', 'λινό', 'λαό', 'μιλά', 'ποια'] },
  { level: 1, base: 'κορίτσι', words: ['κορίτσι', 'ίσο', 'ιός', 'κίτρο', 'σκορ', 'σοκ', 'στο', 'τρίο', 'ρίσκο', 'σίτο', 'τσίρκο', 'κτίριο', 'σκι', 'ροκ', 'τοκ', 'ιστίο', 'ότι', 'σόι'] },
  { level: 1, base: 'σχολείο', words: ['σχολείο', 'σχόλιο', 'όλο', 'όλος', 'όλοι', 'όλες', 'όχι', 'χέλι', 'σόλο', 'όσο', 'λείο', 'ίσο', 'χείλος', 'ιός', 'έλος', 'λόχος', 'όχλος', 'όσοι'] },
  { level: 1, base: 'μουσική', words: ['μουσική', 'μισή', 'μισό', 'μου', 'σου', 'σύκο', 'συκή', 'κόμη', 'μήκος', 'μυς', 'υιός', 'όση', 'οσμή', 'ίση', 'ίσο', 'ιός', 'σόι'] },
  { level: 1, base: 'πατάτες', words: ['πατάτες', 'πάστα', 'πάτε', 'πέτα', 'πάτα', 'πατάς', 'πετάς', 'πάσα', 'τεστ', 'τάπα', 'τσάπα', 'στα', 'τες', 'πες', 'πας', 'σετ', 'απάτες', 'τάπες', 'επτά', 'στέπα', 'πέτσα'] },
  { level: 1, base: 'φεγγάρι', words: ['φεγγάρι', 'φάε', 'φάγε', 'φαΐ', 'για', 'γεια', 'γριά', 'γερά', 'ράφι', 'αέρι', 'έργα', 'αργεί', 'ιερά', 'γράφε', 'γράφει'] },
  // Level 2: 8 letters
  { level: 2, base: 'ποδήλατο', words: ['ποδήλατο', 'πόλη', 'πόλο', 'όλα', 'όλο', 'από', 'απλό', 'παλτό', 'πλάτη', 'ποτό', 'τόπο', 'πηλό', 'πάτο', 'όπλο', 'ήτα', 'πάλη', 'λαό', 'πηδά', 'οπή'] },
  { level: 2, base: 'χελιδόνι', words: ['χελιδόνι', 'χέλι', 'χείλι', 'δείλι', 'δεινό', 'νέο', 'νέοι', 'όχι', 'χιόνι', 'λείο', 'λινό', 'ίδιο', 'δίνει', 'δεν', 'δειλό', 'δειλινό'] },
  { level: 2, base: 'σταφύλια', words: ['σταφύλια', 'σταφύλι', 'σάλι', 'σάλια', 'αλάτι', 'λίστα', 'φίλα', 'φύλα', 'φυτά', 'τσάι', 'σάλα', 'σάλτα', 'τάισα', 'φάλτσα', 'φάτσα', 'αυτί', 'αυτιά', 'ατσάλι', 'φαΐ', 'στυλ', 'λιτά', 'στάλα'] },
  { level: 2, base: 'σοκολάτα', words: ['σοκολάτα', 'κότα', 'κάλτσα', 'στόλο', 'σκάλα', 'σόλα', 'τόσο', 'όλα', 'όλο', 'όλος', 'καλό', 'καλά', 'σάκο', 'κάσα', 'λάκα', 'στάλα', 'οστό', 'στο', 'σοκ', 'τοκ', 'όσο', 'όσα'] },
  { level: 2, base: 'καλοσύνη', words: ['καλοσύνη', 'σύκο', 'σκύλο', 'σκύλα', 'λύκος', 'λύκο', 'ναός', 'νήσο', 'καλή', 'καλό', 'νου', 'νους', 'κάνη', 'ουλή', 'αυλή', 'σκόνη', 'ακοή', 'λύση', 'καύση', 'κλάση', 'όαση', 'ύλη', 'λαός'] },
  { level: 2, base: 'τετράδιο', words: ['τετράδιο', 'έδρα', 'ράδιο', 'ρόδι', 'ρόδα', 'τρία', 'τρίο', 'ιδέα', 'ιερό', 'αέρι', 'αέριο', 'άρτι', 'είδα', 'είτα', 'ιατρό', 'ιερά', 'ρόδια', 'τάδε', 'αετό', 'άδειο', 'τέτοια', 'όρια', 'τρίτο', 'τρίτα'] },
  { level: 2, base: 'ποντικός', words: ['ποντικός', 'ιστό', 'ίσο', 'ιός', 'κοινό', 'κοντό', 'κόπο', 'κόπος', 'νόσο', 'οίκος', 'πιο', 'πόνο', 'πόνος', 'ποσό', 'ποτό', 'τόπος', 'τόπο', 'τόνος', 'τόνο', 'τοπίο', 'νότο', 'όσο', 'τόσο', 'οίκο'] },
  { level: 2, base: 'παραμύθι', words: ['παραμύθι', 'θαύμα', 'μπάρα', 'μαύρα', 'αύρα', 'θύρα', 'πύρα', 'άρμα', 'άρπα', 'θύμα', 'θυμάρι', 'αμπάρι', 'μία', 'πια', 'αίμα', 'άρα'] },
  // Level 3: 9 letters
  { level: 3, base: 'καλοκαίρι', words: ['καλοκαίρι', 'κακό', 'κακά', 'καλά', 'καλό', 'καιρό', 'κιάλια', 'κοράκι', 'καρό', 'κοιλιά', 'κλαρί', 'κρίκο', 'κακία', 'λίρα', 'καλοί', 'κιλά', 'κιλό', 'ρόκα', 'λαοί', 'άκρο', 'κάρα', 'καίρια', 'κλαράκι'] },
  { level: 3, base: 'πορτοκάλι', words: ['πορτοκάλι', 'πόρτα', 'πάρκο', 'πιάτο', 'κιλό', 'κοίτα', 'ρολόι', 'πλοίο', 'ποτάκι', 'καρότο', 'πατρικό', 'παλτό', 'τρόπο', 'τρόπαιο', 'κόλπο', 'κόλπα', 'πίτα', 'πάλι', 'παλιό', 'λίτρο', 'κίτρο', 'τοπίο', 'ρόλο', 'κότα', 'κάρο', 'πικρό', 'πικρά', 'πάτο', 'ποτό', 'λοιπά', 'όριο'] },
  { level: 3, base: 'αεροπλάνο', words: ['αεροπλάνο', 'πλάνο', 'νερό', 'νερά', 'πέρα', 'ρόλο', 'αέρα', 'νέα', 'νέο', 'πονά', 'πόνο', 'πόλο', 'όπλο', 'όπλα', 'όλα', 'όλο', 'παρέα', 'πάρε', 'πλέον', 'έλα', 'ένα', 'πάνα', 'ναό', 'λαό', 'αρένα', 'νεαρό'] },
  { level: 3, base: 'ελεφάντας', words: ['ελεφάντας', 'φέτα', 'φέτες', 'φανέλα', 'άλφα', 'έλατα', 'ένα', 'νέα', 'νέες', 'λένε', 'άνετα', 'έφτανα', 'έφτασα', 'ανέφελα', 'λεφτά', 'φάε', 'φάτε', 'φάνε', 'φτάνε', 'φτάσε', 'ελάτε', 'σέλα', 'στάλα'] },
  { level: 3, base: 'κατσαρόλα', words: ['κατσαρόλα', 'κότα', 'κάρτα', 'κάστρο', 'καρότα', 'σκάλα', 'κράτος', 'κλότσα', 'κάλτσα', 'σόλα', 'ράτσα', 'κατάρα', 'όλα', 'κάσα', 'στάλα', 'ρότα', 'σάκο', 'σάλο'] },
  { level: 3, base: 'τηλεόραση', words: ['τηλεόραση', 'ήτα', 'στήλη', 'τρέλα', 'ρήση', 'όραση', 'ελάτη', 'εορτή', 'έλα', 'ρέστα', 'στολή', 'όλη', 'όση', 'όρη', 'λέρα', 'τέρας', 'τόση', 'τρελή', 'ρητό', 'ροή', 'ορατή', 'αρετή'] },
  { level: 3, base: 'πεταλούδα', words: ['πεταλούδα', 'πέταλο', 'παλτό', 'πατά', 'πέτα', 'πλατύ', 'πολύ', 'πουλά', 'παλέτα', 'λεπτό', 'λεπτά', 'δύο', 'δέλτα', 'απλά', 'απλό', 'απαλό', 'αυτά', 'αυτό', 'αλεπού', 'πάτο', 'πάτε', 'έλα'] },
  { level: 3, base: 'μαγειρική', words: ['μαγειρική', 'μέρα', 'μικρή', 'μικρά', 'κερί', 'κρέμα', 'κρίμα', 'μερικά', 'μεριά', 'ρήμα', 'ρέμα', 'γριά', 'γερά', 'γεια', 'για', 'κιμά', 'κεριά', 'γεράκι', 'μεράκι', 'αέρι', 'ιερά', 'ηρεμία', 'ημέρα', 'κέρμα', 'ρίγα', 'μαγική'] },
];
// A puzzle's `base` has 7 letters on level 1, 8 on level 2 and 9 on level 3, and every list is 15 to 35 words

/** Capitals, no accents, final ς as σ: how letters are shown and compared */
export function wordKey(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ').toUpperCase();
}
const KEY_OK = /^[Α-Ω]{1,12}$/;

/** The goal of a level, in words */
export const WORDS_GOAL: Record<FunLevel, number> = { 1: 6, 2: 9, 3: 12 };

export interface FoundWord { w: string; by: string }
export interface WordsHint { start: string; len: number; key: string }
export interface WordsState {
  puzzle: number; // index into WORD_PUZZLES
  letters: string; // the base's letters in a shuffled order, capitals without accents
  found: FoundWord[];
  goal: number;
  reached: boolean;
  hint: WordsHint | null;
  over: boolean;
}

/** The puzzle's word for a typed key, or undefined */
export function wordFor(puzzle: number, key: string): string | undefined {
  const p = WORD_PUZZLES[puzzle];
  return p?.words.find(w => wordKey(w) === key);
}

function shuffled(letters: string[], random: Random): string[] {
  const a = [...letters];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Whether `letters`, as typed, can be sent: a word of 3 or more letters */
export function wordTyped(letters: string): string | null {
  const key = wordKey(letters);
  return KEY_OK.test(key) && key.length >= 3 ? key : null;
}

/** A cheer for a found word, 1 to 3, bigger for a longer word */
export function cheerOf(w: string): 1 | 2 | 3 {
  return w.length >= 7 ? 3 : w.length >= 5 ? 2 : 1;
}

function start(_players: FunPlayer[], level: FunLevel, random: Random): WordsState {
  const ids = WORD_PUZZLES.flatMap((p, i) => (p.level === level ? [i] : []));
  const puzzle = ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))];
  const base = wordKey(WORD_PUZZLES[puzzle].base).split('');
  let order = shuffled(base, random);
  for (let t = 0; t < 5 && order.join('') === base.join(''); t++) order = shuffled(base, random);
  return { puzzle, letters: order.join(''), found: [], goal: WORDS_GOAL[level], reached: false, hint: null, over: false };
}

function move(state: WordsState, userId: string, m: unknown, random: Random): WordsState | null {
  if (state.over || typeof userId !== 'string' || !m || typeof m !== 'object') return null;
  const { type } = m as { type?: unknown };
  const puzzle = WORD_PUZZLES[state.puzzle];
  if (!puzzle) return null;
  if (type === 'word') {
    const { letters } = m as { letters?: unknown };
    if (typeof letters !== 'string') return null;
    const key = wordTyped(letters);
    const w = key && wordFor(state.puzzle, key);
    if (!key || !w || state.found.some(f => wordKey(f.w) === key)) return null;
    const found = [...state.found, { w, by: userId }];
    const reached = state.reached || found.length >= state.goal;
    return {
      ...state, found, reached,
      hint: state.hint && state.hint.key !== key ? state.hint : null,
      over: found.length >= puzzle.words.length,
    };
  }
  if (type === 'hint') {
    if (state.hint && !state.found.some(f => wordKey(f.w) === state.hint?.key)) return null;
    const left = puzzle.words.filter(w => !state.found.some(f => f.w === w));
    if (!left.length) return null;
    const w = left[Math.min(left.length - 1, Math.floor(random() * left.length))];
    const key = wordKey(w);
    return { ...state, hint: { start: key.slice(0, 2), len: key.length, key } };
  }
  if (type === 'finish') return state.reached ? { ...state, over: true } : null;
  return null;
}

export const wordsRules: FunRules<WordsState> = {
  players: { min: 1, max: 6 },
  start,
  move,
  over: s => s.over,
};
