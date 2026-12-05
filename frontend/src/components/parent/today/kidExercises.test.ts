// npm test (frontend): a kid's exercises of today in her sheet, and which can be reset (#166)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDone, started, whereItIs } from './kidExercises.ts';

const fresh = { status: 'pending' as const, attempts: 0 };

test('a fresh one is not started and offers no reset; any answer, step, mistake, step shown or finish is', () => {
    assert.equal(started(fresh), false);
    assert.equal(whereItIs(fresh, 4), 'δεν ξεκίνησε');
    assert.equal(started({ ...fresh, mistakes: [0, 0, 0, 0] }), false, 'a problem opened, nothing answered');
    for (const a of [{ attempts: 1 }, { stepIndex: 1 }, { mistakes: [0, 2] }, { shown: [0] }, { status: 'completed' as const }])
        assert.equal(started({ ...fresh, ...a }), true, JSON.stringify(a));
});

test('where it is: a problem by its step and mistakes, a plain one by its tries, a finished one by what it paid', () => {
    assert.equal(whereItIs({ ...fresh, attempts: 3, stepIndex: 1, mistakes: [1, 0, 0, 0] }, 4), 'στο βήμα 2 από 4 · 1 λάθος');
    assert.equal(whereItIs({ ...fresh, attempts: 2, stepIndex: 2, mistakes: [0, 0, 0, 0] }, 4), 'στο βήμα 3 από 4');
    assert.equal(whereItIs({ ...fresh, attempts: 2 }), 'ξεκίνησε · 2 λάθη');
    assert.equal(whereItIs({ ...fresh, status: 'completed', attempts: 1, starsAwarded: 3 }, 4), 'έγινε · ⭐3');
    assert.equal(whereItIs({ ...fresh, status: 'completed', attempts: 2 }), 'έγινε · ⭐0');
});

test('the toast says the stars it paid stay', () => {
    assert.equal(resetDone('Α', 'Μπαλόνια', 0), 'Α: «Μπαλόνια» μηδενίστηκε');
    assert.match(resetDone('Α', 'Μπαλόνια', 3), /Τα ⭐3 που είχε δώσει μένουν/);
});
