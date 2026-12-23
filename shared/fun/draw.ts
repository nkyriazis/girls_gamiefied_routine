import type { FunLevel, FunPlayer, FunRules, Random } from './types';

// Ζωγραφιές (🎨): one kid draws a word with her finger, the others pick it from six. Every kid draws twice. The words found
// are won together. The rules are here; the board is frontend/src/components/fun/DrawGame.tsx.

/** A finished stroke: a palette colour and a pen size (indexes the board knows), and x,y,x,y… on a 1000×750 canvas */
export interface DrawStroke { color: number; size: number; pts: number[] }

export const DRAW_COLORS = 8;
export const DRAW_SIZES = 2;
export const DRAW_MAX_STROKES = 60;
export const DRAW_MAX_POINTS = 120;
export const DRAW_CANVAS = { w: 1000, h: 750 };
export const DRAW_TRIES = 3;
export const DRAW_OPTIONS = 6;
export const DRAW_CHOICES = 3;
export const DRAWS_EACH = 2;

export interface DrawState {
  phase: 'choose' | 'draw' | 'shown';
  round: number; // 0-based
  rounds: number;
  drawer: string;
  /** The 3 words the drawer picks from (the same words, fixed, until she picks) */
  choices: string[];
  /** '' until she picks */
  word: string;
  /** The 6 words to guess from: empty until she picks */
  options: string[];
  strokes: DrawStroke[];
  /** Counts every stroke, undo and clear of the round: a move names the number it is, so a repeat means nothing */
  seq: number;
  /** The drawer said «Έτοιμο, μαντέψτε!» (matters when drawer and guessers share a screen) */
  ready: boolean;
  /** The options already crossed out */
  wrong: string[];
  /** The words found so far in the game */
  found: number;
  /** Who found this round's word; '' when nobody did (a 'shown' round) */
  solvedBy: string;
  /** Every word the drawers have picked */
  used: string[];
  /** The kids in turn order, their grades (0: unknown) and the game's level, to deal each round */
  order: string[];
  grades: number[];
  level: number;
}

// The words: three levels, each in groups of six that look alike in some way (animals, food…). The six options are the word
// and five from other groups of its level, so none is easily taken for another.
export const DRAW_WORDS: string[][][] = [
  [ // 1
    ['σκύλος', 'γάτα', 'ψάρι', 'πουλί', 'ποντίκι', 'κουνέλι'],
    ['ήλιος', 'φεγγάρι', 'αστέρι', 'σύννεφο', 'ουράνιο τόξο', 'βροχή'],
    ['μήλο', 'μπανάνα', 'καρπούζι', 'σταφύλι', 'παγωτό', 'πίτσα'],
    ['σπίτι', 'πόρτα', 'παράθυρο', 'κρεβάτι', 'καρέκλα', 'τραπέζι'],
    ['αυτοκίνητο', 'ποδήλατο', 'καράβι', 'αεροπλάνο', 'τρένο', 'λεωφορείο'],
    ['δέντρο', 'λουλούδι', 'βουνό', 'θάλασσα', 'νησί', 'φωτιά'],
    ['μάτι', 'μύτη', 'χέρι', 'πόδι', 'στόμα', 'αυτί'],
    ['βιβλίο', 'μολύβι', 'ψαλίδι', 'τσάντα', 'ρολόι', 'κλειδί'],
    ['καπέλο', 'κάλτσα', 'παπούτσι', 'μπλούζα', 'γυαλιά', 'ομπρέλα'],
    ['μπάλα', 'χαρταετός', 'μπαλόνι', 'κούκλα', 'κουτί', 'τούρτα'],
  ],
  [ // 2
    ['ελέφαντας', 'καμηλοπάρδαλη', 'λιοντάρι', 'πιγκουίνος', 'κροκόδειλος', 'αρκούδα'],
    ['πεταλούδα', 'μέλισσα', 'αράχνη', 'σαλιγκάρι', 'χελώνα', 'βάτραχος'],
    ['ψωμί', 'τυρί', 'αυγό', 'καρότο', 'ντομάτα', 'κεράσι'],
    ['λάμπα', 'τηλέφωνο', 'τηλεόραση', 'καθρέφτης', 'ντουλάπα', 'κουδούνι'],
    ['σχολείο', 'εκκλησία', 'φάρος', 'γέφυρα', 'κάστρο', 'σκηνή'],
    ['ελικόπτερο', 'πύραυλος', 'τρακτέρ', 'μοτοσικλέτα', 'βάρκα', 'ασθενοφόρο'],
    ['σφυρί', 'πριόνι', 'σκάλα', 'φτυάρι', 'μαγνήτης', 'κουβάς'],
    ['κιθάρα', 'πιάνο', 'τύμπανο', 'σκάκι', 'κούνια', 'σβούρα'],
    ['βασιλιάς', 'πειρατής', 'κλόουν', 'αστροναύτης', 'μάγος', 'ψαράς'],
    ['ηφαίστειο', 'χιονάνθρωπος', 'κάκτος', 'μανιτάρι', 'σπηλιά', 'καταρράκτης'],
  ],
  [ // 3
    ['κάβουρας', 'χταπόδι', 'καγκουρό', 'κουκουβάγια', 'δελφίνι', 'φλαμίνγκο'],
    ['τηλεσκόπιο', 'πυξίδα', 'κλεψύδρα', 'φακός', 'μικροσκόπιο', 'αριθμομηχανή'],
    ['κρουασάν', 'ποπ κορν', 'μελιτζάνα', 'ανανάς', 'καρύδα', 'πατάτα'],
    ['ανεμόμυλος', 'πυραμίδα', 'πύργος', 'ναός', 'ιγκλού', 'παλάτι'],
    ['καλάθι', 'ρακέτα', 'πατίνι', 'σκι', 'παγοπέδιλα', 'τέρμα'],
    ['δράκος', 'γοργόνα', 'μονόκερος', 'νεράιδα', 'φάντασμα', 'ρομπότ'],
    ['υποβρύχιο', 'τελεφερίκ', 'γερανός', 'ιστιοπλοϊκό', 'φορτηγό', 'πυροσβεστικό'],
    ['σκούπα', 'σίδερο', 'πλυντήριο', 'φούρνος', 'ψυγείο', 'τοστιέρα'],
    ['δάσος', 'έρημος', 'παραλία', 'λίμνη', 'ποτάμι', 'γαλαξίας'],
    ['βιολί', 'τρομπέτα', 'παλέτα', 'καβαλέτο', 'μικρόφωνο', 'κάμερα'],
  ],
];

const shuffled = <T,>(a: readonly T[], random: Random): T[] => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
};

/** The level a drawer's words come from: a kid of grade 3 or under gets one step easier */
export const drawLevelFor = (grade: number | undefined, level: FunLevel): FunLevel =>
  (grade !== undefined && grade <= 3 ? Math.max(1, level - 1) : level) as FunLevel;

const groupsOf = (level: FunLevel) => DRAW_WORDS[level - 1];

/** The level a word is in, 0 when it is none */
export const levelOfWord = (word: string): number => DRAW_WORDS.findIndex(gs => gs.some(g => g.includes(word))) + 1;

/** `count` words of a level, each from another group, none in `avoid` and none from the groups in `notGroups` */
function pickWords(level: number, count: number, avoid: readonly string[], notGroups: readonly string[][], random: Random): string[] {
  const groups = shuffled(DRAW_WORDS[level - 1].filter(g => !notGroups.includes(g)), random);
  const out: string[] = [];
  for (const g of groups) {
    const free = g.filter(w => !avoid.includes(w));
    if (free.length) out.push(free[Math.floor(random() * free.length)]);
    if (out.length === count) break;
  }
  return out;
}

const choicesFor = (grade: number | undefined, level: FunLevel, used: readonly string[], random: Random): string[] =>
  pickWords(drawLevelFor(grade, level), DRAW_CHOICES, used, [], random);

export const drawRules: FunRules<DrawState> = {
  players: { min: 2, max: 6 },
  start(players: FunPlayer[], level: FunLevel, random: Random): DrawState {
    const first = players[0];
    return {
      phase: 'choose', round: 0, rounds: players.length * DRAWS_EACH, drawer: first.id,
      choices: choicesFor(first.grade, level, [], random), word: '', options: [], strokes: [], seq: 0, ready: false,
      wrong: [], found: 0, solvedBy: '', used: [],
      order: players.map(p => p.id), grades: players.map(p => p.grade ?? 0), level,
    };
  },
  move(state, userId, raw, random) {
    if (state.phase === 'shown' && state.round >= state.rounds - 1) return null;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
    const m = raw as Record<string, unknown>;
    const isDrawer = userId === state.drawer;
    switch (m.t) {
      case 'choose': {
        if (state.phase !== 'choose' || !isDrawer || typeof m.word !== 'string' || !state.choices.includes(m.word)) return null;
        const word = m.word;
        const level = Math.max(1, levelOfWord(word)) as FunLevel;
        const used = [...state.used, word];
        const others = pickWords(level, DRAW_OPTIONS - 1, used, groupsOf(level).filter(g => g.includes(word)), random);
        return { ...state, phase: 'draw', word, options: shuffled([word, ...others], random), used, choices: [] };
      }
      case 'stroke': {
        if (state.phase !== 'draw' || !isDrawer || m.n !== state.seq || state.strokes.length >= DRAW_MAX_STROKES) return null;
        const { color, size, pts } = m;
        if (!Number.isInteger(color) || (color as number) < 0 || (color as number) >= DRAW_COLORS) return null;
        if (!Number.isInteger(size) || (size as number) < 0 || (size as number) >= DRAW_SIZES) return null;
        if (!Array.isArray(pts) || pts.length < 2 || pts.length % 2 !== 0 || pts.length > DRAW_MAX_POINTS * 2) return null;
        for (let i = 0; i < pts.length; i++) {
          const v: unknown = pts[i];
          if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > (i % 2 ? DRAW_CANVAS.h : DRAW_CANVAS.w)) return null;
        }
        return { ...state, strokes: [...state.strokes, { color: color as number, size: size as number, pts: [...(pts as number[])] }], seq: state.seq + 1 };
      }
      case 'undo': {
        if (state.phase !== 'draw' || !isDrawer || m.n !== state.seq || !state.strokes.length) return null;
        return { ...state, strokes: state.strokes.slice(0, -1), seq: state.seq + 1 };
      }
      case 'clear': {
        if (state.phase !== 'draw' || !isDrawer || m.n !== state.seq || !state.strokes.length) return null;
        return { ...state, strokes: [], seq: state.seq + 1 };
      }
      case 'ready': {
        if (state.phase !== 'draw' || !isDrawer || state.ready) return null;
        return { ...state, ready: true };
      }
      case 'guess': {
        if (state.phase !== 'draw' || isDrawer || typeof m.word !== 'string') return null;
        if (!state.options.includes(m.word) || state.wrong.includes(m.word)) return null;
        if (m.word === state.word) return { ...state, phase: 'shown', found: state.found + 1, solvedBy: userId };
        const wrong = [...state.wrong, m.word];
        return wrong.length >= DRAW_TRIES ? { ...state, phase: 'shown', wrong } : { ...state, wrong };
      }
      case 'next': {
        if (state.phase !== 'shown' || m.round !== state.round) return null;
        const round = state.round + 1;
        const at = round % state.order.length;
        return {
          ...state, phase: 'choose', round, drawer: state.order[at], word: '', options: [], strokes: [], seq: 0, ready: false, wrong: [], solvedBy: '',
          choices: choicesFor(state.grades[at] || undefined, state.level as FunLevel, state.used, random),
        };
      }
      default: return null;
    }
  },
  over: s => s.phase === 'shown' && s.round >= s.rounds - 1,
};
