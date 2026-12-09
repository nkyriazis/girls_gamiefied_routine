import { test } from 'node:test';
import assert from 'node:assert/strict';
// shared/lessons.ts as the lesson tools load it (tools/lessons/pack.mjs, lines.mjs, compile.mjs: plain Node, types
// stripped). Node resolves no runtime import of a sibling without its extension, so the file may import types only
// (#155: its exam bank check once imported ./exam and every lesson build failed). This test loads it the same way.
import { EXAM_MIN, examFactsNeeded, lessonProblems } from '../../shared/lessons.ts';

test('shared/lessons.ts loads in plain Node and checks a lesson with an exam bank', () => {
  const lesson = {
    format: 3 as const, id: 'x', grade: 5 as const, subject: 'Ιστορία', title: 'Χ', source: 'σ',
    pieces: [{ id: 'p1', title: 'Ένα', sentences: ['Α.'] }],
    script: [{ do: 'intro' as const }, { do: 'read' as const, piece: 'p1' }, { do: 'ask' as const, piece: 'p1', question: { type: 'true-false' as const, question: 'Σωστό;', correctValue: true } }, { do: 'end' as const }],
    exam: { facts: [], sets: [] },
  };
  const problems = lessonProblems(lesson);
  assert.ok(problems.some(p => p.includes(`at least ${EXAM_MIN.facts}`)), problems.join('; '));
});

test('an exam bank needs facts by the lesson\'s pages', () => {
  assert.equal(examFactsNeeded(0), EXAM_MIN.facts);
  assert.equal(examFactsNeeded(1), EXAM_MIN.factsLeast);
  assert.equal(examFactsNeeded(3), 18);
  assert.equal(examFactsNeeded(10), EXAM_MIN.facts);
});
