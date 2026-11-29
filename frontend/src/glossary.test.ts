import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-expect-error: a plain .mjs script, without types
import { formsIn, parseGlossary, stem, words } from '../scripts/glossary.mjs';

// check-glossary (#146) reads GLOSSARY.md and cuts the code into words: what it reads, and how.

test('the glossary is read term by term, with its _Avoid_ words', () => {
  const terms = parseGlossary(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  const achievement = terms.get('Achievement');
  assert.deepEqual(achievement.avoid.map((a: { word: string }) => a.word), ['bonus', 'Έξτρα', 'δραστηριότητα']);
  assert.ok(achievement.avoid.every((a: { checkable: boolean }) => a.checkable));
  assert.deepEqual(terms.get('Kid').avoid.map((a: { word: string }) => a.word), ['user', 'child', 'player']);
  // A use, not a word: not checkable by word
  assert.deepEqual(terms.get('Problem step').avoid, [{ word: 'step (bare)', greek: false, checkable: false }]);
  assert.match(terms.get('Owner').text, /^the parent who also makes content/);
});

test('a name is cut into its words, folded', () => {
  assert.deepEqual(words('achievementsOpen'), ['achievements', 'open']);
  assert.deepEqual(words('.bonus-fab'), ['bonus', 'fab']);
  assert.deepEqual(words('home.bonus'), ['home', 'bonus']);
  assert.deepEqual(words('ChoreKind'), ['chore', 'kind']);
  assert.deepEqual(words('HTMLElement'), ['html', 'element']);
  assert.deepEqual(words('routine_runs'), ['routine', 'runs']);
  assert.deepEqual(words('🌟 Έξτρα δραστηριότητες'), ['εξτρα', 'δραστηριοτητες']);
});

test('a word is found in its other forms, and not inside another word', () => {
  assert.equal(stem('δραστηριότητα'), 'δραστηριοτητ');
  assert.equal(stem('bonus'), 'bonus');
  assert.deepEqual(formsIn('Νέες δραστηριότητες!', 'δραστηριότητα'), ['δραστηριοτητες']);
  assert.deepEqual(formsIn('bonusOpen', 'bonus'), ['bonus']);
  assert.deepEqual(formsIn('Επιτυχίες', 'επιτυχία'), ['επιτυχιες']);
  assert.deepEqual(formsIn('Το ανέβασμα απέτυχε', 'πέτυχα'), [], 'failed is not achieved');
  assert.deepEqual(formsIn('ebonus', 'bonus'), []);
});
