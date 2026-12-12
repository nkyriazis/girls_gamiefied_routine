// Which words the owner hears (asks.mjs).
//   docker run --rm -v "$PWD":/w -w /w node:24-alpine node --test tools/lessons/speech/asks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateMode, isNumber, lessonWords, sentenceAround, whyAsked } from './asks.mjs';

const lesson = {
  title: 'Τα βουνά της Ελλάδας',
  pieces: [{ sentences: ['Ο Ταΰγετος είναι ψηλό βουνό.', 'Τα βουνά της Πελοποννήσου είναι πολλά.', 'Οι νομάδες ζούσαν στα βουνά.'],
    glossary: [{ term: 'νομάδες', meaning: 'άνθρωποι χωρίς μόνιμο σπίτι' }] }],
  script: [{ do: 'ask', question: { type: 'true-false', question: 'Ο Ταΰγετος είναι στην Πελοπόννησο.' } }],
};
const words = lessonWords(lesson);
// An odd word as listen.py writes it: the span of the clip's spoken text
const ask = (spoken, said, withAt = true) => {
  const a = spoken.indexOf(said);
  return whyAsked({ said, ...(withAt ? { at: [a, a + said.length] } : {}) }, { spoken }, words);
};

test('a name is asked wherever it stands, a capitalised common word is not', () => {
  assert.equal(ask('Ταΰγετος είναι ψηλό βουνό.', 'Ταΰγετος'), 'name');            // at a sentence's start
  assert.equal(ask('Ο Ταΰγετος είναι ψηλό βουνό.', 'Ταΰγετος'), 'name');
  assert.equal(ask('Ψηλό βουνό είναι ο Ταΰγετος.', 'Ψηλό'), null);              // «ψηλό» is written in lower case
  assert.equal(ask('Βουνά υπάρχουν πολλά.', 'Βουνά'), null);
  assert.equal(ask('Ο ποταμός είναι μεγάλος.', 'ποταμός'), null);
});

test('an odd word with no position is judged by its words', () => {
  assert.equal(ask('Ταΰγετος είναι ψηλό βουνό.', 'Ταΰγετος', false), 'name');
  assert.equal(ask('Ψηλό βουνό είναι.', 'Ψηλό', false), null);
});

test('hard words and numbers are asked', () => {
  assert.equal(ask('Οι νομάδες ζούσαν στα βουνά.', 'νομάδες'), 'hard word');
  assert.equal(ask('Από τον 7ο ως τον 11ο αιώνα.', '11ο'), 'number');
  for (const w of ['δεύτερος', 'ενδέκατο', 'εικοστή', 'τρία', 'διακόσια', 'χιλιάδες', 'Πέντε', 'εκατό'])
    assert.ok(isNumber(w), w);
  for (const w of ['ένα', 'πρωταθλητής', 'πρωτεύουσα', 'εκτός', 'δεκάδες', 'βουνό'])
    assert.ok(!isNumber(w), w);
});

test('the gate\'s modes', () => {
  assert.equal(gateMode({}), 'default');
  assert.equal(gateMode({ SPEECH_GATE: 'all' }), 'all');
  assert.throws(() => gateMode({ SPEECH_GATE: 'lenient' }));
});

test('a card shows the sentence that holds the word', () => {
  const t = 'Πρώτη πρόταση. Από πού πήρε ο Μωάμεθ τι; Βάλε κάθε κάρτα.';
  const a = t.indexOf('Μωάμεθ τι;');
  assert.deepEqual(sentenceAround(t, [a, a + 'Μωάμεθ τι;'.length]), ['Από πού πήρε ο ', 'Μωάμεθ τι;', '']);
});
