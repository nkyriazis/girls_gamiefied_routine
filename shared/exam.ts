// A lesson's exam (GLOSSARY.md: Exam, Exam bank, Exam sheet, Exam fact, Exam set; #155). The package carries an
// exam bank: facts of the chapter and sets of facts that belong together, written and read against the book on the
// dev machine (tools/lessons). An exam is never written out: each exam sheet draws its 5 questions from the bank, a
// fact taking one of its shapes (true/false, multiple choice, a blank to fill) with one of its wordings and some of its
// wrong answers, a set taking its own (events in order, pairs, two boxes) on a few of its items. So every sheet is a
// new one, and every wording on it was checked against the book. She answers all 5 before any is marked; then each
// shows its verdict, the right answer and the book's sentence. Why: docs/research/adhd-long-text-study.md (retrieval
// with feedback; easy, cued questions first; missed items again, asked another way).
//
// One module for the server (draws and checks a sheet), the player (shows it) and the packing tool's check.

import { shuffle } from './shuffle';
import type { LessonPiece, LessonQuestion } from './lessons';

// --- The bank (in lesson.json, `exam`) ---

/** One fact of the chapter, the ways to ask it and to answer it right and wrong, and the sentence of the book that
 *  says it (the review shows it). */
export interface ExamFact {
  id: string;
  /** The piece whose sentence says it, and that sentence (by index) */
  piece: string;
  sentence: number;
  /** Ways to ask it (multiple choice) */
  asks: string[];
  /** Wordings of the right answer, each a whole answer to every one of `asks` */
  right: string[];
  /** Wrong answers a child would really give, none of them also right */
  wrong: string[];
  /** Statements of it that are true, and ones that are not (true/false) */
  truths: string[];
  falsehoods: string[];
  /** A sentence with one gap, `{0}`, its word, and words that don't fit it (fill the blank) */
  blanks?: { text: string; answer: string; decoys: string[] }[];
}

/** Facts that belong together; a sheet asks about a few of them at once. */
export type ExamSet = { id: string; question: string; piece?: string } & (
  /** Events in the order they happened (or steps in the order they come) */
  | { kind: 'order'; items: string[] }
  /** Each thing with its own (a person and what they did, a place and what is there) */
  | { kind: 'pairs'; pairs: { left: string; right: string }[] }
  /** Cards in two boxes (then / now, cause / effect…) */
  | { kind: 'bins'; bins: [string, string]; items: { text: string; bin: 0 | 1 }[] }
);

export interface ExamBank { facts: ExamFact[]; sets: ExamSet[] }

/** What a bank needs at least, so that sheets are many and different (the packing tool's check, and the import's) */
export const EXAM_MIN = { facts: 25, sets: 2, asks: 2, right: 3, wrong: 6, truths: 2, falsehoods: 2, decoys: 3, setItems: 4, binItems: 6 } as const;

// --- A sheet ---

export const SHEET_SIZE = 5;
/** A sheet with at least this many right pays a star… */
export const SHEET_PAYS_AT = 4;
/** …for at most this many sheets of a lesson a day */
export const PAID_SHEETS_A_DAY = 3;

/** A question drawn for a sheet: the fact or set it asks (`from`), in the shape the players draw */
export interface ExamQuestion { from: string; question: LessonQuestion }

/** A kid's sheet of a lesson's exam: drawn once, answered in order, marked when the last answer comes in. */
export interface ExamSheet {
  id: string;
  userId: string;
  lessonId: string;
  questions: ExamQuestion[];
  /** Her answers, in order (one per question answered so far) */
  answers: unknown[];
  createdAt: string;
  updatedAt: string;
  /** When the last answer came in and the sheet was marked */
  checkedAt?: string;
  /** Per question, right or not (once marked) */
  results?: boolean[];
  starsAwarded?: number;
}

/** What STATE carries of a kid's exam of a lesson, for the parents (bounded: kids × lessons). */
export interface ExamResult {
  userId: string;
  lessonId: string;
  sheets: number;
  right: number;
  asked: number;
  /** The facts she misses most, most first (at most 3): how it is asked, and the book's sentence */
  missed: { ask: string; sentence: string; times: number }[];
}

/** What she was asked before, per question of her marked sheets: the newest last */
export interface ExamPast { from: string; type: string; right: boolean; at: string }

export function pastOf(sheets: ExamSheet[]): ExamPast[] {
  return sheets.filter(s => s.checkedAt && s.results)
    .sort((a, b) => a.checkedAt!.localeCompare(b.checkedAt!))
    .flatMap(s => s.questions.map((q, i) => ({ from: q.from, type: q.question.type, right: !!s.results![i], at: s.checkedAt! })));
}

// --- The shapes: one table, so a new kind of question is one entry (and its renderer), never a new rule ---

/**
 * A shape an exam question can take. Every sheet rule is written against this table, not against a shape by name:
 * easier shapes first (`ease`), as many different shapes as the facts allow (at least 3 when they can), at most one
 * `long` question (the sets: they take a while), and a fact she missed last time asked in another shape that `fits`
 * it. To add a kind of question: a field on ExamFact or a kind of ExamSet for what it needs (with its minimum in
 * examProblems and lesson.schema.json), an entry here, and its renderer in ExamPlayer.tsx; no rule changes.
 */
export interface ExamShapeRule<E> {
  /** The question's type, as the players draw it */
  type: LessonQuestion['type'];
  /** Lower is easier: recognising, then choosing, then recalling a word, then the sets */
  ease: number;
  /** Takes a while (at most one on a sheet) */
  long: boolean;
  /** Whether this fact or set has what the shape needs */
  fits: (entry: E) => boolean;
  /** The question, drawn with this seed */
  draw: (entry: E, seed: string) => LessonQuestion;
}

const pick = <T>(xs: readonly T[], seed: string): T => shuffle(xs, seed)[0];

/** The shapes a fact can take */
export const FACT_SHAPES: ExamShapeRule<ExamFact>[] = [
  { type: 'true-false', ease: 0, long: false, fits: f => f.truths.length > 0 && f.falsehoods.length > 0,
    draw: (f, seed) => {
      const truth = shuffle([true, false], `${seed}:tf`)[0];
      return { type: 'true-false', question: pick(truth ? f.truths : f.falsehoods, `${seed}:say`), correctValue: truth };
    } },
  { type: 'multiple-choice', ease: 1, long: false, fits: f => f.asks.length > 0 && f.right.length > 0 && f.wrong.length >= 3,
    draw: (f, seed) => {
      const options = shuffle([pick(f.right, `${seed}:right`), ...shuffle(f.wrong, `${seed}:wrong`).slice(0, 3)], `${seed}:options`);
      return { type: 'multiple-choice', question: pick(f.asks, `${seed}:ask`), options, correctIndex: options.findIndex(o => f.right.includes(o)) };
    } },
  { type: 'fill-blank', ease: 2, long: false, fits: f => (f.blanks?.length ?? 0) > 0,
    draw: (f, seed) => {
      const b = pick(f.blanks!, `${seed}:blank`);
      return { type: 'fill-blank', prompt: 'Συμπλήρωσε το κενό.', textWithGaps: b.text, correctAnswers: [b.answer],
        options: shuffle([b.answer, ...shuffle(b.decoys, `${seed}:decoys`).slice(0, 3)], `${seed}:bank`) };
    } },
];

/** The shapes a set can take (each kind of set has its own) */
export const SET_SHAPES: ExamShapeRule<ExamSet>[] = [
  { type: 'ordering', ease: 3, long: true, fits: s => s.kind === 'order',
    draw: (s, seed) => {
      // Four of its events, in their order
      const items = (s as Extract<ExamSet, { kind: 'order' }>).items;
      const kept = shuffle(items.map((_, i) => i), seed).slice(0, 4).sort((a, b) => a - b);
      return { type: 'ordering', prompt: s.question, items: kept.map(i => ({ id: `e${i}`, content: items[i] })) };
    } },
  { type: 'match-pairs', ease: 4, long: true, fits: s => s.kind === 'pairs',
    draw: (s, seed) => ({ type: 'match-pairs', prompt: s.question, pairs: shuffle((s as Extract<ExamSet, { kind: 'pairs' }>).pairs, seed).slice(0, 4) }) },
  { type: 'sort', ease: 5, long: true, fits: s => s.kind === 'bins',
    draw: (s, seed) => {
      // Five cards, both boxes in them
      const set = s as Extract<ExamSet, { kind: 'bins' }>;
      const byBin = [0, 1].map(b => shuffle(set.items.filter(it => it.bin === b), `${seed}:${b}`));
      const two = [byBin[0][0], byBin[1][0]].filter(Boolean);
      const rest = shuffle([...byBin[0].slice(1), ...byBin[1].slice(1)], `${seed}:rest`).slice(0, 5 - two.length);
      return { type: 'sort', question: set.question, bins: set.bins, items: shuffle([...two, ...rest], `${seed}:cards`) };
    } },
];

/** How easy a question's type is (the table's `ease`; an unknown one last) */
export const easeOf = (type: string) => [...FACT_SHAPES, ...SET_SHAPES].find(r => r.type === type)?.ease ?? 99;

/**
 * Draw a sheet of SHEET_SIZE questions from the bank, the same for the same seed. Facts and sets in this order:
 * never asked, then missed the last time (oldest first), then the rest by when she had them last. At most one long
 * question (a set, when the bank has one it can draw), the facts for the rest. Each fact, those with fewer shapes
 * choosing first, takes the shape that fits it and is least used on the sheet so far, never the one it was missed in
 * when another fits. Easier questions first.
 */
export function drawSheet(bank: ExamBank, past: ExamPast[], seed: string): ExamQuestion[] {
  const last = new Map<string, ExamPast>();
  for (const p of past) last.set(p.from, p);
  const order = <T extends { id: string }>(items: T[], salt: string) => {
    const fresh = shuffle(items.filter(i => !last.has(i.id)), `${seed}:${salt}:new`);
    const seen = items.filter(i => last.has(i.id)).sort((a, b) => last.get(a.id)!.at.localeCompare(last.get(b.id)!.at));
    return [...fresh, ...seen.filter(i => !last.get(i.id)!.right), ...seen.filter(i => last.get(i.id)!.right)];
  };
  const used = new Map<string, number>();
  const choose = <E extends { id: string }>(entry: E, rules: ExamShapeRule<E>[], salt: string) => {
    const fitting = shuffle(rules.filter(r => r.fits(entry)), `${seed}:${salt}`);
    const before = last.get(entry.id);
    const fresh = before && !before.right ? fitting.filter(r => r.type !== before.type) : fitting;
    const pool = fresh.length ? fresh : fitting;
    return pool.sort((a, b) => (used.get(a.type) ?? 0) - (used.get(b.type) ?? 0))[0];
  };

  const questions: ExamQuestion[] = [];
  const set = order(bank.sets, 'sets').find(s => SET_SHAPES.some(r => r.fits(s)));
  if (set) {
    const rule = choose(set, SET_SHAPES, set.id)!;
    used.set(rule.type, 1);
    questions.push({ from: set.id, question: rule.draw(set, `${seed}:${set.id}`) });
  }
  const short = FACT_SHAPES.filter(r => !r.long);
  const facts = order(bank.facts, 'facts').filter(f => short.some(r => r.fits(f))).slice(0, SHEET_SIZE - questions.length);
  const fitCount = (f: ExamFact) => short.filter(r => r.fits(f)).length;
  for (const f of [...facts].sort((a, b) => fitCount(a) - fitCount(b))) {
    const rule = choose(f, short, f.id)!;
    used.set(rule.type, (used.get(rule.type) ?? 0) + 1);
    questions.push({ from: f.id, question: rule.draw(f, `${seed}:${f.id}`) });
  }
  // Facts in the order they were picked, then by ease (a stable sort keeps that order within a shape)
  const rank = new Map(facts.map((f, i) => [f.id, i]));
  return questions.sort((a, b) => easeOf(a.question.type) - easeOf(b.question.type) || (rank.get(a.from) ?? 0) - (rank.get(b.from) ?? 0));
}

/** The text of a question, as the player shows it */
export const questionText = (q: LessonQuestion) => ('question' in q ? q.question : q.prompt ?? '');

/** The right answer in words (the review shows it). */
export function answerWords(q: LessonQuestion, piece?: LessonPiece): string {
  switch (q.type) {
    case 'multiple-choice': return q.options[q.correctIndex];
    case 'true-false': return q.correctValue ? 'Σωστό' : 'Λάθος';
    case 'fill-blank': return q.correctAnswers.reduce((t, a, i) => t.replace(`{${i}}`, a), q.textWithGaps);
    case 'ordering': return q.items.map((it, i) => `${i + 1}. ${it.content}`).join('\n');
    case 'match-pairs': return q.pairs.map(p => `${p.left} → ${p.right}`).join('\n');
    case 'find-sentence': return piece?.sentences[q.sentences[0]] ?? '';
    case 'sort': return q.bins.map((b, k) => `${b}: ${q.items.filter(it => it.bin === k).map(it => it.text).join(', ')}`).join('\n');
    case 'spot': return q.regions[q.correct]?.label ?? 'το σημείο με το πράσινο πλαίσιο';
  }
}

/** Her answer in words, for the review (null when there is none to show) */
export function givenWords(q: LessonQuestion, answer: unknown): string | null {
  switch (q.type) {
    case 'multiple-choice': return typeof answer === 'number' ? q.options[answer] ?? null : null;
    case 'true-false': return typeof answer === 'boolean' ? (answer ? 'Σωστό' : 'Λάθος') : null;
    case 'fill-blank': return Array.isArray(answer) ? q.textWithGaps.replace(/\{(\d+)\}/g, (_, i) => String(answer[Number(i)] ?? '…')) : null;
    default: return null;
  }
}

/** Everything that would make a bank thin or wrong, in words (empty: it draws). The schema checks the shape. */
export function examProblems(bank: ExamBank, pieces: LessonPiece[]): string[] {
  const problems: string[] = [];
  const m = EXAM_MIN;
  if (bank.facts.length < m.facts) problems.push(`exam: ${bank.facts.length} facts, at least ${m.facts}`);
  if (bank.sets.length < m.sets) problems.push(`exam: ${bank.sets.length} sets, at least ${m.sets}`);
  const ids = new Set<string>();
  const same = (xs: string[]) => new Set(xs.map(x => x.trim().toLowerCase())).size !== xs.length;
  for (const f of bank.facts) {
    const at = `exam fact ${f.id}`;
    if (ids.has(f.id)) problems.push(`${at}: id used twice`);
    ids.add(f.id);
    const piece = pieces.find(p => p.id === f.piece);
    if (!piece) problems.push(`${at}: no piece ${f.piece}`);
    else if (f.sentence < 0 || f.sentence >= piece.sentences.length) problems.push(`${at}: sentence ${f.sentence} is no sentence of piece ${f.piece}`);
    const counts: [keyof typeof m, string[]][] = [['asks', f.asks], ['right', f.right], ['wrong', f.wrong], ['truths', f.truths], ['falsehoods', f.falsehoods]];
    for (const [k, xs] of counts) {
      if (xs.length < m[k]) problems.push(`${at}: ${xs.length} ${k}, at least ${m[k]}`);
      if (same(xs)) problems.push(`${at}: two ${k} are the same`);
    }
    const rights = new Set(f.right.map(x => x.trim().toLowerCase()));
    for (const w of f.wrong) if (rights.has(w.trim().toLowerCase())) problems.push(`${at}: «${w}» is both right and wrong`);
    for (const b of f.blanks ?? []) {
      if ([...b.text.matchAll(/\{(\d+)\}/g)].length !== 1 || !b.text.includes('{0}')) problems.push(`${at}: a blank's text needs exactly one {0}`);
      if (b.decoys.length < m.decoys) problems.push(`${at}: a blank has ${b.decoys.length} decoys, at least ${m.decoys}`);
      if (b.decoys.includes(b.answer)) problems.push(`${at}: a blank's answer «${b.answer}» is also a decoy`);
    }
  }
  for (const s of bank.sets) {
    const at = `exam set ${s.id}`;
    if (ids.has(s.id)) problems.push(`${at}: id used twice`);
    ids.add(s.id);
    if (s.piece && !pieces.some(p => p.id === s.piece)) problems.push(`${at}: no piece ${s.piece}`);
    if (s.kind === 'order' && (s.items.length < m.setItems || same(s.items))) problems.push(`${at}: at least ${m.setItems} different events`);
    if (s.kind === 'pairs') {
      if (s.pairs.length < m.setItems) problems.push(`${at}: at least ${m.setItems} pairs`);
      if (same(s.pairs.map(p => p.left)) || same(s.pairs.map(p => p.right))) problems.push(`${at}: two pairs share a side`);
    }
    if (s.kind === 'bins') {
      if (s.items.length < m.binItems) problems.push(`${at}: at least ${m.binItems} cards`);
      if (s.items.filter(i => i.bin === 0).length < 2 || s.items.filter(i => i.bin === 1).length < 2) problems.push(`${at}: at least 2 cards in each box`);
      if (same(s.items.map(i => i.text))) problems.push(`${at}: two cards are the same`);
    }
  }
  return problems;
}
