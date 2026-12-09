import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'fs';
import path from 'path';
import { zipSync } from 'fflate';
import { DataConfig } from '../../shared/types';
import { Lesson, lessonProblems, rightAnswer } from '../../shared/lessons';
import {
  ExamBank, ExamFact, ExamPast, ExamSheet, FACT_SHAPES, SET_SHAPES, SHEET_SIZE, drawSheet, easeOf, examProblems, pastOf
} from '../../shared/exam';
import { tempDir } from './helpers';

// A lesson's exam (#155, shared/exam.ts): a sheet is drawn from the bank by the shapes' table, answered unmarked,
// marked at its last answer, and pays a star at 4 of 5 for 3 sheets a lesson a day. Through server.inject, on this
// file's own data and library.
const dir = tempDir();
const cfg: DataConfig = {
  schemaVersion: 3,
  users: [{ id: 'u1', name: 'Α', avatar: { type: 'emoji', value: '👧' }, color: 'gold', grade: 5 }],
  tasks: [], routines: [], routineTasks: [], kidRoutines: [], flows: [], schedules: [], rewards: [], deeds: [], settings: { timezone: 'Europe/Athens' }
};
writeFileSync(path.join(dir, 'data.json'), JSON.stringify(cfg));
writeFileSync(path.join(dir, 'exercises.json'), JSON.stringify({ exercises: [] }));
process.env.DATA_FILE = path.join(dir, 'data.json');
process.env.EXERCISES_FILE = path.join(dir, 'exercises.json');
process.env.DB_FILE = path.join(dir, 'routine.db');
process.env.LESSONS_DIR = path.join(dir, 'lessons');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { reloadConfig } = require('../src/config') as typeof import('../src/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { server } = require('../src/server') as typeof import('../src/server');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { store, appState } = require('../src/db') as typeof import('../src/db');
{ const r = reloadConfig(); if (r?.type !== 'updated') throw new Error('test config rejected: ' + JSON.stringify(r).slice(0, 400)); }
before(() => server.ready());

const fact = (i: number, blanks = i % 2 === 0): ExamFact => ({
  id: `f${i}`, piece: 'p1', sentence: i % 2,
  asks: [`Ερώτηση ${i};`, `Αλλιώς ${i};`], right: [`σωστό ${i}`, `ορθό ${i}`, `σωστά ${i}`],
  wrong: [1, 2, 3, 4, 5, 6].map(k => `λάθος ${i}.${k}`), truths: [`αληθές ${i}`, `αλήθεια ${i}`], falsehoods: [`ψευδές ${i}`, `ψέμα ${i}`],
  ...(blanks ? { blanks: [{ text: `Το {0} ${i}.`, answer: `λέξη${i}`, decoys: ['άλλη', 'κάποια', 'τρίτη'] }] } : {}),
});
const bank: ExamBank = {
  facts: Array.from({ length: 25 }, (_, i) => fact(i)),
  sets: [
    { id: 's1', kind: 'order', question: 'Βάλε στη σειρά.', items: ['α', 'β', 'γ', 'δ', 'ε'] },
    { id: 's2', kind: 'pairs', question: 'Ταίριαξε.', pairs: [1, 2, 3, 4].map(k => ({ left: `Λ${k}`, right: `Δ${k}` })) },
    { id: 's3', kind: 'bins', question: 'Στα κουτιά.', bins: ['Τότε', 'Τώρα'], items: [0, 0, 0, 1, 1, 1].map((bin, k) => ({ text: `κ${k}`, bin: bin as 0 | 1 })) },
  ],
};
const pieces = [{ id: 'p1', title: 'Ένα', sentences: ['Πρώτη πρόταση.', 'Δεύτερη πρόταση.'] }];

test('a sheet: 5 questions, one long, at least 3 shapes, easier first, the same for the same seed', () => {
  for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const sheet = drawSheet(bank, [], seed);
    assert.equal(sheet.length, SHEET_SIZE);
    assert.equal(new Set(sheet.map(q => q.from)).size, SHEET_SIZE, 'nothing twice');
    const types = sheet.map(q => q.question.type);
    assert.equal(types.filter(t => SET_SHAPES.some(r => r.type === t)).length, 1, 'one long question');
    assert.ok(new Set(types).size >= 3, `three shapes: ${types}`);
    assert.deepEqual(types.map(easeOf), [...types.map(easeOf)].sort((a, b) => a - b), 'easier first');
    assert.deepEqual(drawSheet(bank, [], seed), sheet);
  }
});

test('a drawn multiple choice has one right option and three wrong ones; a blank has its word in the bank', () => {
  for (const seed of ['1', '2', '3', '4', '5', '6', '7', '8']) {
    for (const { from, question: q } of drawSheet(bank, [], seed)) {
      const f = bank.facts.find(x => x.id === from);
      if (q.type === 'multiple-choice') {
        assert.equal(q.options.length, 4);
        assert.ok(f!.right.includes(q.options[q.correctIndex]));
        assert.equal(q.options.filter(o => f!.wrong.includes(o)).length, 3);
      }
      if (q.type === 'fill-blank') assert.ok(q.options.includes(q.correctAnswers[0]));
      if (q.type === 'true-false') assert.ok((q.correctValue ? f!.truths : f!.falsehoods).includes(q.question));
    }
  }
});

test('the draw: new facts first, then the missed ones in another shape, then the ones had longest ago', () => {
  const first = drawSheet(bank, [], 's');
  const had = new Set(first.map(q => q.from));
  const at = '2026-11-01T10:00:00Z';
  const past: ExamPast[] = first.map(q => ({ from: q.from, type: q.question.type, right: true, at }));
  // While new facts last, none she had comes back
  assert.ok(drawSheet(bank, past, 't').every(q => !had.has(q.from)));
  // Every fact had once: the missed one comes first, in another shape
  const all: ExamPast[] = bank.facts.map((f, i) => ({ from: f.id, type: 'multiple-choice', right: i !== 7, at: `2026-11-0${1 + (i % 5)}T10:00:00Z` }));
  const next = drawSheet(bank, all, 'u');
  const missed = next.find(q => q.from === 'f7');
  assert.ok(missed, 'the missed fact is on the sheet');
  assert.notEqual(missed!.question.type, 'multiple-choice');
});

test('every shape in the table draws a question its checker marks right with the right answer', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { checkExerciseAnswer } = require('../src/db') as typeof import('../src/db');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { asExercise, checkOwn } = require('../../shared/lessons') as typeof import('../../shared/lessons');
  const questions = [...FACT_SHAPES.map(r => r.draw(bank.facts[0], 'x')), ...bank.sets.map(s => SET_SHAPES.find(r => r.fits(s))!.draw(s, 'x'))];
  for (const q of questions) {
    const right = checkOwn(q, rightAnswer(q)) ?? checkExerciseAnswer(asExercise({ id: 'l', title: 't' }, q, 'x')!, rightAnswer(q));
    assert.ok(right, q.type);
  }
});

test('a thin or wrong bank is refused by the package check', () => {
  assert.deepEqual(examProblems(bank, pieces), []);
  const thin = examProblems({ facts: bank.facts.slice(0, 3), sets: [] }, pieces);
  assert.ok(thin.some(p => p.includes('facts, at least 25')) && thin.some(p => p.includes('sets, at least 2')));
  const bad = examProblems({ ...bank, facts: [...bank.facts.slice(1), { ...fact(0), wrong: ['σωστό 0', 'α'], sentence: 9 }] }, pieces);
  assert.ok(bad.some(p => p.includes('both right and wrong')));
  assert.ok(bad.some(p => p.includes('2 wrong, at least 6')));
  assert.ok(bad.some(p => p.includes('sentence 9 is no sentence')));
});

test('the import judges mechanics only: a thin bank imports, a wrong one never', () => {
  const thin = { facts: bank.facts.slice(0, 3).map(f => ({ ...f, wrong: f.wrong.slice(0, 1) })), sets: [] };
  assert.deepEqual(examProblems(thin, pieces, { content: false }), []);
  assert.ok(examProblems(thin, pieces, { pages: 1 }).some(p => p.includes('facts, at least 15')));
  const bad = examProblems({ ...bank, facts: [{ ...fact(0), wrong: ['σωστό 0'], sentence: 9 }] }, pieces, { content: false });
  assert.ok(bad.some(p => p.includes('both right and wrong')) && bad.some(p => p.includes('sentence 9 is no sentence')));
  assert.ok(!bad.some(p => p.includes('at least')));
  assert.deepEqual(examProblems({ facts: [], sets: [] }, pieces, { content: false }), ['exam: the bank is empty']);
});

// --- On the server ---

const lesson: Lesson = {
  format: 3, id: 'exam-e-1', grade: 5, subject: 'Ιστορία', title: 'Δοκιμή', source: 'βιβλίο, σελ. 1', pieces,
  script: [
    { do: 'intro' }, { do: 'read', piece: 'p1' },
    { do: 'ask', piece: 'p1', question: { type: 'true-false', question: 'Σωστό;', correctValue: true } },
    { do: 'end' },
  ],
  exam: bank,
};
const BOUNDARY = '----exam-test';
async function importLesson(l: Lesson) {
  const zip = Buffer.from(zipSync({ 'lesson.json': new TextEncoder().encode(JSON.stringify(l)) }));
  const payload = Buffer.concat([Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="l.zip"\r\nContent-Type: application/zip\r\n\r\n`),
    zip, Buffer.from(`\r\n--${BOUNDARY}--\r\n`)]);
  return server.inject({ method: 'POST', url: '/api/admin/lessons', payload, headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` } });
}
const openSheet = (id = 'exam-e-1') => server.inject({ method: 'POST', url: `/api/lessons/${id}/exam`, payload: { userId: 'u1' } });
const answer = async (sheet: ExamSheet, index: number, a: unknown) =>
  (await server.inject({ method: 'POST', url: '/api/lessons/exam-e-1/exam/answer', payload: { userId: 'u1', sheetId: sheet.id, index, answer: a } })).json() as ExamSheet;
const stars = () => store.getStars('u1');

test('a package with a bank imports, and its summary says so; one without has none', async () => {
  assert.deepEqual(lessonProblems(lesson), []);
  const r = await importLesson(lesson);
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(r.json().lesson.exam, { facts: 25, sets: 3 });
  const plain = { ...lesson, id: 'plain-e-1' };
  delete plain.exam;
  const p = await importLesson(plain);
  assert.equal(p.statusCode, 200, p.body);
  assert.equal(p.json().lesson.exam, undefined);
  assert.equal((await openSheet('plain-e-1')).json().error, 'Αυτό το μάθημα δεν έχει τεστ.');
});

test('the exam opens once the lesson is finished', async () => {
  const r = await openSheet();
  assert.equal(r.statusCode, 400);
  assert.equal(r.json().error, 'Το τεστ ανοίγει όταν τελειώσεις το μάθημα.');
  for (const [at, a] of [[0, undefined], [1, undefined], [2, true]] as const) {
    await server.inject({ method: 'POST', url: '/api/lessons/exam-e-1/script-step', payload: a === undefined ? { userId: 'u1', at } : { userId: 'u1', at, answer: a } });
  }
  assert.equal((await openSheet()).statusCode, 200);
});

test('a sheet: kept while open, answers unmarked till the last, a repeat is a no-op; 4 of 5 pays, 3 sheets a day', async () => {
  const sheet = (await openSheet()).json() as ExamSheet;
  assert.equal(sheet.questions.length, 5);
  assert.deepEqual((await openSheet()).json().id, sheet.id, 'her unfinished sheet, not a new one');
  let s = await answer(sheet, 0, rightAnswer(sheet.questions[0].question));
  assert.equal(s.answers.length, 1);
  assert.equal(s.results, undefined, 'not marked yet');
  s = await answer(sheet, 0, 'again');
  assert.equal(s.answers.length, 1, 'a repeat changes nothing');
  assert.equal((await answer(sheet, 3, 'skip')).answers.length, 1, 'only the next question');
  assert.ok(appState && (await appState()).examSheets.some(x => x.id === sheet.id), 'STATE carries the open sheet');

  const before = stars();
  for (let i = 1; i < 5; i++) s = await answer(sheet, i, i === 4 ? 'wrong' : rightAnswer(sheet.questions[i].question));
  assert.ok(s.checkedAt);
  assert.deepEqual(s.results, [true, true, true, true, false]);
  assert.equal(s.starsAwarded, 1);
  assert.equal(stars(), before + 1);

  // Two more paid sheets today, then a fourth pays nothing
  const take = async (right: number) => {
    const next = (await openSheet()).json() as ExamSheet;
    let out = next;
    for (let i = 0; i < 5; i++) out = await answer(next, i, i < right ? rightAnswer(next.questions[i].question) : 'wrong');
    return out;
  };
  assert.equal((await take(5)).starsAwarded, 1);
  assert.equal((await take(3)).starsAwarded, 0, '3 of 5 pays nothing');
  assert.equal((await take(4)).starsAwarded, 1);
  assert.equal((await take(5)).starsAwarded, 0, 'three paid sheets a day');
  assert.equal(stars(), before + 3);

  const state = await appState();
  const result = state.examResults.find(r => r.userId === 'u1' && r.lessonId === 'exam-e-1')!;
  assert.equal(result.sheets, 5);
  assert.equal(result.asked, 25);
  assert.equal(result.right, 4 + 5 + 3 + 4 + 5);
  assert.ok(result.missed.length > 0 && result.missed.length <= 3);
  assert.equal(state.examSheets.length, 0, 'no sheet open');
  assert.equal(pastOf(store.examSheets.all()).length, 25);
});
