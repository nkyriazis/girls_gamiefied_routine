import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examLessons } from './exams.ts';

const lesson = (id: string, exam = true) => ({
  id, grade: 5 as const, subject: 'Ιστορία', title: id, source: '', pieces: 3, scriptSteps: 10, stars: { adhd: 3, plain: 3 }, talk: [], importedAt: '',
  ...(exam ? { exam: { facts: 25, sets: 2 } } : {}),
});
const run = (lessonId: string, extra: object) => ({ id: `u1:${lessonId}`, userId: 'u1', lessonId, at: 3, mistakes: {}, paid: [], startedAt: '', updatedAt: '', round: 1, ...extra });

test('an exam is hers once she finished a lesson of her class that has a bank; a replay keeps it', () => {
  const lessons = [lesson('a'), lesson('b'), lesson('c', false), { ...lesson('d'), grade: 3 as const }];
  const runs = [run('a', { completedAt: 'x' }), run('b', {}), run('c', { completedAt: 'x' }), run('d', { completedAt: 'x' })];
  assert.deepEqual(examLessons({ id: 'u1', grade: 5 }, lessons, runs).map(l => l.id), ['a']);
  assert.deepEqual(examLessons({ id: 'u1', grade: 5 }, lessons, [run('b', { round: 2 })]).map(l => l.id), ['b'], 'replaying it');
  assert.deepEqual(examLessons({ id: 'u2', grade: 5 }, lessons, runs), [], 'another kid’s run');
  assert.deepEqual(examLessons({ id: 'u1' }, lessons, runs), [], 'no class');
});
