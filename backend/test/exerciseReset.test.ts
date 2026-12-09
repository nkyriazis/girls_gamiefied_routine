import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { DataConfig, ExerciseAssignment, ProblemExercise } from '../../shared/types';
import { tempDir } from './helpers';

// A parent's reset (#166, GLOSSARY.md: Reset): one of a kid's exercises of today, daily or extra, back to not started
// (pending, no tries, step 0, no mistakes, nothing shown), keeping its id, exercise, day and kind. The stars it paid
// stay where they went; done again, it pays again. Only today's, only the kid named. Its own pools and database.
const dir = tempDir();
const icon = { type: 'emoji' as const, value: 'x' };
const cfg: DataConfig = {
  schemaVersion: 3,
  users: [
    { id: 'u1', name: 'A', avatar: icon, color: 'red', grade: 3 },
    { id: 'u2', name: 'B', avatar: icon, color: 'blue', grade: 3 },
  ],
  tasks: [], routines: [], routineTasks: [], kidRoutines: [], flows: [], schedules: [], rewards: [],
  settings: { timezone: 'Europe/Athens', exercisesPerDay: 1, extraProblemsPerDay: 10 }
};
const balloons: ProblemExercise = {
  id: 'p', type: 'problem', category: 'Προβλήματα', title: 'Μπαλόνια', stars: 3,
  story: 'Έχει [25 ευρώ|known]. Κάθε μπαλόνι [3 ευρώ|known], [κόκκινο|extra]. [Πόσα μπαλόνια|sought];',
  steps: [
    { kind: 'tag', phase: 'read', prompt: 'Τι ξέρουμε;' },
    { kind: 'choice', phase: 'plan', prompt: 'Πράξη;', options: ['25 + 3', '25 : 3'], correctIndex: 1 },
    { kind: 'numbers', phase: 'solve', prompt: 'Λύνουμε', rows: [{ label: 'Μπαλόνια', answer: 8 }, { label: 'Ρέστα', answer: 1 }] },
    { kind: 'order', phase: 'check', prompt: 'Σειρά', items: ['πρώτο', 'δεύτερο', 'τρίτο'] }
  ]
};
const solved: unknown[] = [['known', 'known', 'extra', 'sought'], 1, [8, 1], ['πρώτο', 'δεύτερο', 'τρίτο']];
const pools = path.join(dir, 'pools');
mkdirSync(pools);
writeFileSync(path.join(pools, 'g.json'), JSON.stringify({ grades: [3], exercises: ['g1', 'g2', 'g3', 'g4'].map(id => ({ ...balloons, id })) }));
writeFileSync(path.join(dir, 'data.json'), JSON.stringify(cfg));
writeFileSync(path.join(dir, 'exercises.json'), JSON.stringify({ exercises: [] }));
process.env.DATA_FILE = path.join(dir, 'data.json');
process.env.EXERCISES_FILE = path.join(dir, 'exercises.json');
process.env.DB_FILE = path.join(dir, 'routine.db');
process.env.EXERCISE_POOLS_DIR = pools;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { reloadConfig } = require('../src/config') as typeof import('../src/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const db = require('../src/db') as typeof import('../src/db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { server } = require('../src/server') as typeof import('../src/server');
if (reloadConfig()?.type !== 'updated') throw new Error('test config rejected');
const { store } = db;
before(() => server.ready());

const starsOf = (userId: string) => store.getStars(userId);
const answer = (id: string, step: number, value: unknown) => db.answerExerciseAssignment(id, { step, value });
const finish = async (id: string) => {
  const from = store.exerciseAssignments.get(id)!.stepIndex ?? 0;
  for (let i = from; i < solved.length; i++) await answer(id, i, solved[i]);
};
const reset = (id: string, userId: string) =>
  server.inject({ method: 'POST', url: `/api/exercise-assignments/${id}/reset`, payload: { userId } });
const resets = () => store.recentLogs(500).filter(l => l.type === 'EXERCISE_RESET');
/** What a fresh draw of the same exercise looks like */
const fresh = (a: ExerciseAssignment): ExerciseAssignment => ({
  id: a.id, userId: a.userId, exerciseId: a.exerciseId, date: a.date, status: 'pending', attempts: 0, assignedAt: a.assignedAt,
  ...(a.extra ? { extra: true } : {}), ...(a.retryOf ? { retryOf: a.retryOf } : {}),
});

test('a daily problem half done, with a step shown, goes back to not started', async () => {
  await db.ensureDailyAssignments();
  const [daily] = store.exerciseAssignments.all('userId = ?', 'u1');
  await answer(daily.id, 0, ['known', 'known', 'known', 'sought']);
  await answer(daily.id, 0, solved[0]);
  await db.revealExerciseAssignment(daily.id, 1);
  const played = store.exerciseAssignments.get(daily.id)!;
  assert.deepEqual([played.stepIndex, played.mistakes?.[0], played.shown], [1, 1, [1]]);

  const res = await reset(daily.id, 'u1');
  assert.equal(res.statusCode, 200, res.body);
  assert.deepEqual(store.exerciseAssignments.get(daily.id), fresh(played));
  assert.deepEqual(res.json(), fresh(played));
  assert.deepEqual(resets()[0]?.details, {
    assignmentId: daily.id, userId: 'u1', exerciseId: daily.exerciseId, extra: false, status: 'pending', attempts: played.attempts,
    stepIndex: 1, mistakes: played.mistakes, shown: [1], starsAwarded: 0,
  });
  // It plays again from step 0
  assert.equal((await answer(daily.id, 0, solved[0])).correct, true);
});

test('a finished one is pending again; the stars it paid stay, and doing it again pays again', async () => {
  const [daily] = store.exerciseAssignments.all('userId = ?', 'u1');
  await finish(daily.id);
  const paid = store.exerciseAssignments.get(daily.id)!;
  assert.equal(paid.status, 'completed');
  const stars = starsOf('u1');
  assert.ok((paid.starsAwarded ?? 0) > 0);

  assert.equal((await reset(daily.id, 'u1')).statusCode, 200);
  assert.deepEqual(store.exerciseAssignments.get(daily.id), fresh(paid));
  assert.equal(starsOf('u1'), stars, 'the stars stay where they went');
  const { status, starsAwarded } = resets()[0].details as { status: string; starsAwarded: number };
  assert.deepEqual([status, starsAwarded], ['completed', paid.starsAwarded], 'the log says what it had paid');
  await finish(daily.id);
  assert.equal(starsOf('u1'), stars + 3, 'done again, it pays again');
});

test('an extra stays an extra', async () => {
  const extra = await db.startExtraProblem('u1');
  await answer(extra.id, 0, solved[0]);
  assert.equal((await reset(extra.id, 'u1')).statusCode, 200);
  const after = store.exerciseAssignments.get(extra.id)!;
  assert.deepEqual(after, fresh({ ...extra, extra: true }));
  assert.equal(after.extra, true);
});

test("another kid's, a past day's or an unknown one is refused, and nothing changes", async () => {
  const [daily] = store.exerciseAssignments.all('userId = ?', 'u2');
  await answer(daily.id, 0, solved[0]);
  const past: ExerciseAssignment = { ...daily, id: 'past', date: '2000-01-01', stepIndex: 2, mistakes: [1, 0, 0, 0] };
  store.exerciseAssignments.put(past);
  const was = JSON.stringify(store.exerciseAssignments.all());
  const logged = resets().length;
  for (const [id, userId, error] of [
    [daily.id, 'u1', /άλλου παιδιού/], ['past', 'u2', /σημερινής/], ['nothing', 'u2', /Δεν υπάρχει/],
  ] as const) {
    const res = await reset(id, userId);
    assert.equal(res.statusCode, 400);
    assert.match(res.json().error, error);
  }
  assert.equal(JSON.stringify(store.exerciseAssignments.all()), was);
  assert.equal(resets().length, logged);
});
