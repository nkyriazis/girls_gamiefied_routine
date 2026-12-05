import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import path from 'path';
import { zipSync } from 'fflate';
import { DataConfig } from '../../shared/types';
import { LESSON_FORMAT, Lesson, LessonRun, ScriptStepResult, lessonLines, lessonProblems, lessonSummary } from '../../shared/lessons';
import { MIGRATED_FORMAT, migrateLesson } from '../../shared/lessonMigrations';
import { tempDir } from './helpers';

// The lessons library (lessons.ts): a package imports whole or not at all, and a kid plays the script step by step.
// A wrong try lights the evidence; the second shows the answer and moves on; a starred script step pays once, ever;
// a script step that isn't where she is changes nothing. Through server.inject, on this file's own data and library.
const dir = tempDir();
const cfg: DataConfig = {
  schemaVersion: 3,
  users: [{ id: 'u1', name: 'Α', avatar: { type: 'emoji', value: '👧' }, color: 'gold', grade: 5 },
    { id: 'u2', name: 'Β', avatar: { type: 'emoji', value: '👧' }, color: 'gold', grade: 5, adhd: true }], tasks: [], routines: [], routineTasks: [],
  kidRoutines: [], flows: [], schedules: [], rewards: [], deeds: [], settings: { timezone: 'Europe/Athens' }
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
const { lessonSummaries, loadLibrary } = require('../src/lessons') as typeof import('../src/lessons');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { store } = require('../src/db') as typeof import('../src/db');
{ const r = reloadConfig(); if (r?.type !== 'updated') throw new Error('test config rejected: ' + JSON.stringify(r).slice(0, 400)); }
before(() => server.ready());

const lesson: Lesson = {
  format: 3, id: 'test-e-1', grade: 5, subject: 'Ιστορία', title: 'Δοκιμή', source: 'βιβλίο, σελ. 1',
  pieces: [{ id: 'p1', title: 'Ένα', sentences: ['Πρώτη πρόταση.', 'Δεύτερη πρόταση.'], key: 1 }],
  script: [
    { do: 'intro' },
    { do: 'choose', question: 'Πώς;', options: [{ value: 'listen', label: 'Άκου', icon: '🦉' }, { value: 'read', label: 'Διάβασε', icon: '👀' }] },
    { do: 'read', piece: 'p1' },
    { do: 'ask', piece: 'p1', question: { type: 'multiple-choice', question: 'Ποια;', options: ['α', 'β', 'γ'], correctIndex: 1, evidence: [1] }, star: true },
    { do: 'ask', piece: 'p1', question: { type: 'sort', question: 'Κουτιά', bins: ['Α', 'Β'], items: [{ text: 'x', bin: 0 }, { text: 'y', bin: 1 }] }, star: true },
    { do: 'end' },
  ],
};

const BOUNDARY = '----lesson-test';
async function importZip(files: Record<string, Uint8Array>) {
  const zip = Buffer.from(zipSync(files));
  const payload = Buffer.concat([Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="l.zip"\r\nContent-Type: application/zip\r\n\r\n`),
    zip, Buffer.from(`\r\n--${BOUNDARY}--\r\n`)]);
  return server.inject({ method: 'POST', url: '/api/admin/lessons', payload, headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` } });
}
const json = (l: unknown) => new TextEncoder().encode(JSON.stringify(l));
const play = async (at: number, answer?: unknown) =>
  (await server.inject({ method: 'POST', url: '/api/lessons/test-e-1/script-step', payload: answer === undefined ? { userId: 'u1', at } : { userId: 'u1', at, answer } })).json() as ScriptStepResult;
const stars = async () => ((await server.inject({ method: 'GET', url: '/api/users' })).json() as { id: string; stars: number }[])[0].stars;

test('the example lesson has no problems; a broken one says what', () => {
  assert.deepEqual(lessonProblems(lesson), []);
  const broken: Lesson = { ...lesson, script: [{ do: 'ask', piece: 'p1', question: { type: 'true-false', question: '?', correctValue: true, evidence: [5] } }] };
  const problems = lessonProblems(broken);
  assert.ok(problems.some(p => p.includes('before it is read')));
  assert.ok(problems.some(p => p.includes('evidence 5')));
  assert.ok(problems.some(p => p.includes('last step must be end')));
  // A hard word must be written as the text has it (it is marked there), and the book's pages must be in the package
  const words: Lesson = { ...lesson, pieces: [{ ...lesson.pieces[0], glossary: [{ term: 'προτάσεις', meaning: 'x' }], easy: { 7: 'y' } }],
    script: [{ do: 'book', when: 'before' }, ...lesson.script] };
  const more = lessonProblems(words);
  assert.ok(more.some(p => p.includes('«προτάσεις» is in none')));
  assert.ok(more.some(p => p.includes('easy 7')));
  assert.ok(more.some(p => p.includes('book step needs pages')));
  assert.deepEqual(lessonProblems({ ...words, pieces: [{ ...lesson.pieces[0], glossary: [{ term: 'πρόταση', meaning: 'x' }] }],
    pages: [{ file: 'pages/p1.jpg', page: '45' }] }, new Set(['pages/p1.jpg'])), []);
  // A question about a picture shows it in place of the text: the picture must be in the package
  const looking: Lesson = { ...lesson, script: lesson.script.map(s => s.do === 'ask' ? { ...s, picture: 'images/map.jpg' } : s) };
  assert.ok(lessonProblems(looking).some(p => p.includes('picture images/map.jpg is not in the package')));
  assert.deepEqual(lessonProblems(looking, new Set(['images/map.jpg'])), []);
});

test('a package that is not a lesson is refused, and nothing is written', async () => {
  const bad = await importZip({ 'lesson.json': json({ ...lesson, script: [{ do: 'end' }, { do: 'end' }] }) });
  assert.equal(bad.statusCode, 400);
  assert.match(bad.json().error, /^Το μάθημα/);
  assert.equal(existsSync(path.join(dir, 'lessons', 'test-e-1')), false);
  const notZip = await server.inject({ method: 'POST', url: '/api/admin/lessons', payload: Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="x.zip"\r\n\r\nhello\r\n--${BOUNDARY}--\r\n`), headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` } });
  assert.equal(notZip.statusCode, 400);
  // A package has its own limit (LESSON_MAX_BYTES), bigger than other uploads': 11 MB reaches the lesson checks
  const big = await importZip({ 'lesson.json': json(lesson), 'audio/0123456789abcdef.mp3': new Uint8Array(11 * 1024 * 1024).map((_, i) => (i * 2654435761) >>> 24) });
  assert.notEqual(big.statusCode, 413, 'an 11 MB package is not refused as too big');
});

test('a kid plays the script: choice, a wrong try with its evidence, the answer shown after two, a star once', async () => {
  const ok = await importZip({ 'lesson.json': json(lesson) });
  assert.equal(ok.statusCode, 200, ok.body);
  const before = await stars();

  assert.equal((await play(0)).run.at, 1);
  assert.equal((await play(5)).run.at, 1, 'a script step that is not hers changes nothing');
  const chose = await play(1, 'listen');
  assert.deepEqual(chose.run.choices, { mode: 'listen' });
  assert.equal((await play(2)).run.at, 3);

  const wrong = await play(3, 0);
  assert.equal(wrong.correct, false);
  assert.deepEqual(wrong.evidence, { piece: 'p1', sentences: [1] });
  assert.equal(wrong.run.at, 3);
  const again = await play(3, 2);
  assert.equal(again.shown, 1, 'the second wrong try shows the right answer');
  assert.equal(again.run.at, 4, 'and moves on');
  assert.equal(again.starsAwarded, 1, 'the effort still pays its star');

  const sorted = await play(4, [0, 1]);
  assert.equal(sorted.correct, true);
  assert.equal(sorted.run.at, 5);
  assert.ok(sorted.run.completedAt);
  assert.equal(await stars(), before + 2);

  // A replay, from the end: a new time through. Her place is the start again and the lesson isn't finished until
  // she reaches its end again; the stars stay, and a starred script step never pays twice
  const replayed = (await server.inject({ method: 'POST', url: '/api/lessons/test-e-1/replay', payload: { userId: 'u1' } })).json() as LessonRun;
  assert.equal(replayed.at, 0);
  assert.equal(replayed.round, 2);
  assert.equal(replayed.completedAt, undefined, 'a new time through is not finished');
  assert.deepEqual(replayed.paid, [3, 4], 'what paid stays paid');
  let last: ScriptStepResult | undefined;
  for (const [s, a] of [[0], [1, 'read'], [2], [3, 1], [4, [0, 1]]] as [number, unknown?][]) {
    last = await play(s, a);
    assert.equal(last.starsAwarded, 0, `script step ${s} pays nothing the second time`);
    if (s < 4) assert.equal(last.run.completedAt, undefined, 'not finished on the way');
  }
  assert.equal(await stars(), before + 2);
  assert.ok(last?.run.completedAt, 'finished again at the end');
  assert.equal(last?.run.round, 2);
  const finished = store.recentLogs(50).filter(l => l.type === 'LESSON_FINISHED' && (l.details as { lessonId: string }).lessonId === 'test-e-1');
  assert.deepEqual(finished.map(l => (l.details as { round: number }).round), [2, 1], 'each time through logs its round');
});

test('a replay is only from the end: anywhere else it changes nothing and answers her run', async () => {
  const replay = async (userId: string) =>
    (await server.inject({ method: 'POST', url: '/api/lessons/test-e-1/replay', payload: { userId } })).json() as LessonRun;
  const replays = () => store.recentLogs(200).filter(l => l.type === 'LESSON_REPLAYED').length;
  const logged = replays();
  // Never opened: her run as it would start, nothing written
  const fresh = await replay('u2');
  assert.equal(fresh.at, 0);
  assert.equal(fresh.round, 1);
  assert.equal(store.lessonRuns.get('u2:test-e-1'), undefined, 'nothing stored');
  // In the middle: as she is
  await server.inject({ method: 'POST', url: '/api/lessons/test-e-1/script-step', payload: { userId: 'u2', at: 0 } });
  const middle = store.lessonRuns.get('u2:test-e-1');
  assert.equal(middle?.at, 1);
  assert.deepEqual(await replay('u2'), middle, 'her run, unchanged');
  assert.deepEqual(store.lessonRuns.get('u2:test-e-1'), middle);
  assert.equal(replays(), logged, 'no LESSON_REPLAYED');
});

// One lesson, two paths: the ADHD switch (ConfigUser.adhd) plays the script steps masked `for: 'adhd'`, every other
// kid the `plain` ones; unmasked ones are on both. Her place is always a script step on her path, and only it pays.
const masked: Lesson = {
  ...lesson, id: 'test-e-2',
  script: [
    { do: 'intro' },
    { do: 'move', icon: '🤸', text: 'Σήκω!', warmup: true, for: 'adhd' },
    { do: 'read', piece: 'p1' },
    { do: 'ask', piece: 'p1', question: { type: 'true-false', question: 'Σωστό;', correctValue: true, evidence: [0] }, think: 'adhd', star: true },
    { do: 'move', icon: '🧘', text: 'Ανάσες.', for: 'adhd' },
    { do: 'ask', piece: 'p1', question: { type: 'multiple-choice', question: 'Ποια;', options: ['α', 'β', 'γ'], correctIndex: 1, evidence: [1] }, star: true, for: 'plain' },
    { do: 'end' },
  ],
};

test('each kid plays her own path of one package; the checks hold each path whole', async () => {
  assert.deepEqual(lessonProblems(masked), []);
  assert.deepEqual(lessonSummary(masked, '').stars, { adhd: 1, plain: 2 });
  // A path missing a piece's reading, or an intro masked away, is refused
  const holed: Lesson = { ...masked, script: masked.script.map(s => s.do === 'read' ? { ...s, for: 'adhd' as const } : s.do === 'intro' ? { ...s, for: 'plain' as const } : s) };
  const problems = lessonProblems(holed);
  assert.ok(problems.some(p => p.includes('piece p1 is never read on the plain path')));
  assert.ok(problems.some(p => p.includes('is on every path')));

  assert.equal((await importZip({ 'lesson.json': json(masked) })).statusCode, 200);
  const go = async (userId: string, at: number, answer?: unknown) =>
    (await server.inject({ method: 'POST', url: '/api/lessons/test-e-2/script-step', payload: answer === undefined ? { userId, at } : { userId, at, answer } })).json() as ScriptStepResult;

  // Plain (u1): no moves; both questions
  assert.equal((await go('u1', 0)).run.at, 2, 'the warm-up is passed over');
  assert.equal((await go('u1', 2)).run.at, 3);
  assert.equal((await go('u1', 3, true)).run.at, 5, 'the break is passed over');
  const plainEnd = await go('u1', 5, 1);
  assert.equal(plainEnd.run.at, 6);
  assert.ok(plainEnd.run.completedAt);
  assert.deepEqual(plainEnd.run.paid, [3, 5]);

  // ADHD (u2): the moves; the plain-only question is passed over
  assert.equal((await go('u2', 0)).run.at, 1);
  assert.equal((await go('u2', 1)).run.at, 2);
  assert.equal((await go('u2', 2)).run.at, 3);
  assert.equal((await go('u2', 3, true)).run.at, 4);
  const adhdEnd = await go('u2', 4);
  assert.equal(adhdEnd.run.at, 6, 'the plain-only question is passed over');
  assert.ok(adhdEnd.run.completedAt);
  assert.deepEqual(adhdEnd.run.paid, [3]);
  assert.equal((await go('u2', 5, 1)).starsAwarded, 0, 'a script step off her path pays nothing');
});

// #146 (lessons): a script step is played at /script-step with `at`, a replay is /replay; the old routes answer
// Fastify's 404 and change nothing (a kiosk on an older bundle can't move her place until it reloads).
const OLD_LESSON_ROUTES = [
  ['/api/lessons/test-e-1/step', { userId: 'u1', stop: 0 }],
  ['/api/lessons/test-e-1/restart', { userId: 'u1' }],
] as const;
test('the old lesson routes are gone, and a body naming the place `stop` is refused', async () => {
  const where = async () => (await server.inject({ method: 'POST', url: '/api/lessons/test-e-1/script-step', payload: { userId: 'u1', at: 9999 } })).json() as ScriptStepResult;
  const before = await where();
  for (const [url, payload] of OLD_LESSON_ROUTES) {
    const res = await server.inject({ method: 'POST', url, payload });
    assert.equal(res.statusCode, 404, url);
    assert.match(res.json().message, /not found/, `${url}: no such route, not a missing lesson`);
  }
  assert.deepEqual((await where()).run, before.run, 'her place is as it was');
  const old = await server.inject({ method: 'POST', url: '/api/lessons/test-e-1/script-step', payload: { userId: 'u1', stop: 0 } });
  assert.equal(old.statusCode, 400);
  assert.equal(old.json().error, "body must have required property 'at'");
});

// #146 (lessons): format 3 calls the questions across pieces at a lesson's end its recall section, `recall` on an ask
// where format 2 said `review`. A lesson made before comes in taken forward: a package on import, and a folder already
// in the library when it loads, which is written forward once with the old lesson.json kept beside it.
const FORMAT_2_KEY = 'review';
const FORMAT_2 = {
  ...lesson, format: 2, id: 'test-e-3',
  script: [...lesson.script.slice(0, -1), { do: 'ask', question: { type: 'true-false', question: 'Θυμάσαι;', correctValue: true }, review: true, star: true }, { do: 'end' }],
};
const logsOf = (type: string) => store.recentLogs(200).filter(l => l.type === type);

test('a lesson is taken forward one format at a time to LESSON_FORMAT; anything else is left for the schema', () => {
  assert.equal(MIGRATED_FORMAT, LESSON_FORMAT, 'the last migration ends at LESSON_FORMAT');
  const old = structuredClone(FORMAT_2);
  const { lesson: now, from } = migrateLesson(old);
  assert.equal(from, 2);
  assert.deepEqual(old, FORMAT_2, 'what it was given is not changed');
  assert.equal((now as Lesson).format, 3);
  const last = (l: { script: unknown[] }) => l.script[l.script.length - 2];
  assert.deepEqual(last(now as Lesson), { do: 'ask', question: (last(FORMAT_2) as { question: unknown }).question, recall: true, star: true });
  assert.deepEqual(lessonProblems(now as Lesson), []);
  for (const as of [lesson, { ...lesson, format: 9 }, null, 'x']) assert.deepEqual(migrateLesson(as), { lesson: as }, JSON.stringify(as).slice(0, 30));
});

test('a format-2 package imports, written as format 3', async () => {
  const res = await importZip({ 'lesson.json': json(FORMAT_2) });
  assert.equal(res.statusCode, 200, res.body);
  const served = (await server.inject({ method: 'GET', url: '/api/lessons/test-e-3' })).json() as Lesson;
  assert.equal(served.format, 3);
  assert.equal(served.script.filter(s => s.do === 'ask' && s.recall).length, 1);
  assert.ok(served.script.every(s => !(FORMAT_2_KEY in s)), 'no ask says it the old way');
  const disk = JSON.parse(readFileSync(path.join(dir, 'lessons', 'test-e-3', 'lesson.json'), 'utf-8'));
  assert.deepEqual(disk, served, 'the folder holds format 3');
  assert.equal(existsSync(path.join(dir, 'lessons', 'test-e-3', 'lesson.json.pre-v3')), false, 'an import keeps nothing old');
  const logged = logsOf('LESSON_IMPORTED').find(l => (l.details as { id: string }).id === 'test-e-3');
  assert.equal((logged?.details as { from?: number }).from, 2, 'LESSON_IMPORTED says it came in format 2');
});

test('a format-2 folder in the library is written forward once, the old lesson.json kept beside it, and plays', async () => {
  const folder = path.join(dir, 'lessons', 'test-e-4');
  mkdirSync(folder, { recursive: true });
  const text = JSON.stringify({ ...FORMAT_2, id: 'test-e-4' }, null, 2);
  writeFileSync(path.join(folder, 'lesson.json'), text);
  const imported = statSync(path.join(folder, 'lesson.json')).mtime.toISOString();
  const migrated = () => logsOf('LESSON_MIGRATED').filter(l => (l.details as { id: string }).id === 'test-e-4');
  loadLibrary();
  assert.deepEqual(migrated().map(l => l.details), [{ id: 'test-e-4', from: 2, to: 3, kept: 'lesson.json.pre-v3' }]);
  assert.equal(readFileSync(path.join(folder, 'lesson.json.pre-v3'), 'utf-8'), text, 'the old text, byte for byte');
  const disk = JSON.parse(readFileSync(path.join(folder, 'lesson.json'), 'utf-8')) as Lesson;
  assert.equal(disk.format, 3);
  const recallScriptStep = disk.script[disk.script.length - 2];
  assert.equal(recallScriptStep.do === 'ask' && recallScriptStep.recall, true);
  assert.equal(lessonSummaries().find(l => l.id === 'test-e-4')?.importedAt, imported, 'its import time stays');
  assert.equal(statSync(path.join(folder, 'lesson.json')).mtime.toISOString(), imported, 'and so does the file\'s');
  // Loaded again (a restart, another import): read as it is, nothing written or logged again
  loadLibrary();
  loadLibrary();
  assert.equal(migrated().length, 1, 'LESSON_MIGRATED once');
  assert.equal(readFileSync(path.join(folder, 'lesson.json.pre-v3'), 'utf-8'), text);
  // It plays, to its recall question
  const go = async (at: number, answer?: unknown) =>
    (await server.inject({ method: 'POST', url: '/api/lessons/test-e-4/script-step', payload: answer === undefined ? { userId: 'u1', at } : { userId: 'u1', at, answer } })).json() as ScriptStepResult;
  for (const [at, a] of [[0], [1, 'read'], [2], [3, 1], [4, [0, 1]]] as [number, unknown?][]) await go(at, a);
  const recalled = await go(5, true);
  assert.equal(recalled.correct, true);
  assert.equal(recalled.run.at, 6);
});

test('a lesson may say what was asked of her (#157): listed by it first, its title under; without it, as before', async () => {
  assert.deepEqual(lessonLines({ ...lesson, asked: undefined, chapter: '16', subject: 'Ιστορία', title: 'Τ' }),
    { first: 'Τ', second: 'Ιστορία · κεφάλαιο 16' });
  assert.deepEqual(lessonLines({ ...lesson, asked: 'Ιστορία κεφάλαιο 16', title: 'Τ' }), { first: 'Ιστορία κεφάλαιο 16', second: 'Τ' });
  assert.equal('asked' in lessonSummary(lesson, ''), false, 'a lesson without it adds nothing to STATE');
  const asked = { ...lesson, id: 'test-e-asked', asked: 'Γεωγραφία σελίδες 52–54' };
  assert.deepEqual(lessonProblems(asked), []);
  const res = await importZip({ 'lesson.json': json(asked) });
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(lessonSummary(asked, '').asked, 'Γεωγραφία σελίδες 52–54');
  const served = (await server.inject({ method: 'GET', url: '/api/lessons/test-e-asked' })).json() as Lesson;
  assert.equal(served.asked, 'Γεωγραφία σελίδες 52–54');
  const empty = await importZip({ 'lesson.json': json({ ...asked, id: 'test-e-asked2', asked: '' }) });
  assert.equal(empty.statusCode, 400, 'an empty one is refused by the schema');
});

// A parent's reset (#166): her place back to the start, as if never opened, her open exam sheet dropped. The stars
// she earned stay, and so does `paid`: a starred script step pays once ever, so playing it again pays nothing.
test('a reset takes her back to the start, drops her open exam sheet, and keeps what was paid paid', async () => {
  const id = 'test-e-reset';
  assert.equal((await importZip({ 'lesson.json': json({ ...lesson, id }) })).statusCode, 200);
  const go = async (userId: string, at: number, answer?: unknown) =>
    (await server.inject({ method: 'POST', url: `/api/lessons/${id}/script-step`, payload: answer === undefined ? { userId, at } : { userId, at, answer } })).json() as ScriptStepResult;
  const reset = (userId: string) => server.inject({ method: 'POST', url: `/api/admin/lessons/${id}/reset`, payload: { userId } });
  const resets = () => store.recentLogs(500).filter(l => l.type === 'LESSON_RESET');
  const before = await stars();
  for (const [at, a] of [[0], [1, 'read'], [2], [3, 0], [3, 1], [4, [0, 1]]] as [number, unknown?][]) await go('u1', at, a);
  const finished = store.lessonRuns.get(`u1:${id}`)!;
  assert.ok(finished.completedAt);
  assert.equal(await stars(), before + 2);
  // An open exam sheet and a checked one (her record)
  const now = new Date().toISOString();
  const sheet = (sheetId: string, checkedAt?: string) => store.examSheets.put({
    id: sheetId, userId: 'u1', lessonId: id, questions: [], answers: [], createdAt: now, updatedAt: now, ...(checkedAt ? { checkedAt, results: [] } : {})
  });
  sheet('open-sheet');
  sheet('checked-sheet', now);

  const res = await reset('u1');
  assert.equal(res.statusCode, 200, res.body);
  const run = store.lessonRuns.get(`u1:${id}`)!;
  assert.deepEqual([run.at, run.round, run.completedAt, run.mistakes, run.choices], [0, 1, undefined, {}, undefined]);
  assert.deepEqual(run.paid, [3, 4], 'what paid stays paid');
  assert.deepEqual(store.examSheets.all('userId = ? AND lessonId = ?', 'u1', id).map(s => s.id), ['checked-sheet'], 'only the open sheet goes');
  assert.equal(await stars(), before + 2, 'the stars stay');
  const [logged] = resets();
  assert.deepEqual(logged.details, { lessonId: id, userId: 'u1', at: 5, round: 1, completed: true, paid: 2, examSheetsDropped: 1 });
  // Played again: nothing pays twice
  for (const [at, a] of [[0], [1, 'listen'], [2], [3, 1], [4, [0, 1]]] as [number, unknown?][]) assert.equal((await go('u1', at, a)).starsAwarded, 0);
  assert.equal(await stars(), before + 2);

  // A kid who never opened it: nothing written, nothing logged; another kid's place is left alone
  const count = resets().length;
  assert.equal((await reset('u2')).statusCode, 200);
  assert.equal(store.lessonRuns.get(`u2:${id}`), undefined);
  assert.equal(resets().length, count);
  assert.ok(store.lessonRuns.get(`u1:${id}`)?.completedAt, 'u1 untouched');
  // An unknown kid or lesson is refused
  assert.equal((await reset('nobody')).statusCode, 400);
  assert.equal((await server.inject({ method: 'POST', url: '/api/admin/lessons/no-such/reset', payload: { userId: 'u1' } })).statusCode, 404);
});
