// npm test (frontend): an open player closes when a parent resets what it plays (#166)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseWentBack, lessonWentBack } from './resets.ts';
import { examLessons } from './exams.ts';

test('an exercise went back only when a reset took tries, a step or its finish away', () => {
    const fresh = { status: 'pending' as const, attempts: 0 };
    const mid = { status: 'pending' as const, attempts: 3, stepIndex: 2 };
    assert.equal(exerciseWentBack(fresh, { ...fresh, attempts: 1 }), false, 'a wrong try');
    assert.equal(exerciseWentBack(mid, { ...mid, attempts: 4, stepIndex: 3 }), false, 'a step solved');
    assert.equal(exerciseWentBack(mid, { ...mid, status: 'completed', attempts: 5 }), false, 'finished');
    assert.equal(exerciseWentBack(mid, mid), false, 'another STATE, the same');
    assert.equal(exerciseWentBack(mid, fresh), true);
    assert.equal(exerciseWentBack({ status: 'completed', attempts: 1 }, fresh), true);
    assert.equal(exerciseWentBack({ status: 'pending', attempts: 0, stepIndex: 1 }, fresh), true, 'a step shown, then reset');
});

const run = (at: number, round = 1, completedAt?: string) =>
    ({ id: 'u1:l', userId: 'u1', lessonId: 'l', at, round, mistakes: {}, paid: [], startedAt: '', updatedAt: '', ...(completedAt ? { completedAt } : {}) });

test('a lesson went back on a reset, never on her own moves or a replay', () => {
    assert.equal(lessonWentBack(undefined, run(1)), false, 'opened');
    assert.equal(lessonWentBack(run(3), run(4)), false, 'a script step played');
    assert.equal(lessonWentBack(run(5, 1, 'x'), run(0, 2)), false, 'a replay');
    assert.equal(lessonWentBack(run(4), run(0)), true);
    assert.equal(lessonWentBack(run(2, 3), run(0, 1)), true, 'a replayed one reset');
    assert.equal(lessonWentBack(run(2), undefined), true, 'its run gone');
});

test('a reset lesson has no exam card, so an open exam closes', () => {
    const lessons = [{ id: 'l', grade: 5, exam: { facts: 25, sets: 2 } }] as Parameters<typeof examLessons>[1];
    const user = { id: 'u1', grade: 5 };
    assert.equal(examLessons(user, lessons, [run(5, 1, 'x')]).length, 1);
    assert.equal(examLessons(user, lessons, [run(0, 1)]).length, 0);
});
