import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-expect-error: a plain .mjs script, without types
import { cssNames, formsIn, parseGlossary, stem, stemIn, words } from '../scripts/glossary.mjs';

// check-glossary (#146) reads GLOSSARY.md and cuts the code into words: what it reads, and how.

test('the glossary is read term by term, with its _Avoid_ words', () => {
  const terms = parseGlossary(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  const achievement = terms.get('Achievement');
  assert.deepEqual(achievement.avoid.map((a: { word: string }) => a.word), ['bonus', 'Έξτρα', 'δραστηριότητα']);
  assert.ok(achievement.avoid.every((a: { checkable: boolean }) => a.checkable));
  assert.deepEqual(terms.get('Kid').avoid.map((a: { word: string }) => a.word), ['user', 'child', 'player']);
  // A use, not a word: check-glossary checks it the way its rule's `uses` says
  assert.deepEqual(terms.get('Deed').avoid, [{ word: 'chore (for both kinds)', greek: false, checkable: false }]);
  // A use, not a word: not checkable by word
  assert.deepEqual(terms.get('Problem step').avoid, [{ word: 'step (bare)', greek: false, checkable: false }]);
  assert.match(terms.get('Owner').text, /^the parent who also makes content/);
});

test('a name is cut into its words, folded', () => {
  assert.deepEqual(words('achievementsOpen'), ['achievements', 'open']);
  assert.deepEqual(words('.bonus-fab'), ['bonus', 'fab']);
  assert.deepEqual(words('home.bonus'), ['home', 'bonus']);
  assert.deepEqual(words('DeedKind'), ['deed', 'kind']);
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

test('a term owns its words by an explicit stem: every form of «επιτυχία» is the achievement\'s, «απέτυχε» is not', () => {
  for (const w of ['επιτυχώς', 'Επιτυχής', 'επιτυχημένα', 'Επιτυχία!', 'επιτυχίες']) assert.deepEqual(stemIn(w, 'επιτυχ').length, 1, w);
  assert.deepEqual(stemIn('Το πέτυχα! Το πέτυχες!', 'πετυχ'), ['πετυχα', 'πετυχες']);
  assert.deepEqual(stemIn('Το ανέβασμα απέτυχε', 'πετυχ'), [], 'failed is not achieved');
  // The cut stem alone missed them: «επιτυχία» → επιτυχι, which «επιτυχώς» doesn't start with
  assert.deepEqual(formsIn('επιτυχώς', 'επιτυχία'), []);
});

test('a stylesheet gives its selectors and custom properties, not its comments or values', () => {
  const css = `/* .bonus-old was here */
.bonus-fab:hover, .dock > .x { --bonus-glow: 1px; color: var(--accent); }
@media (max-width: 600px) { .chore-card { padding: 0 } }`;
  assert.deepEqual(cssNames(css), [
    { kind: 'selector', text: '.bonus-fab:hover, .dock > .x', line: 2 },
    { kind: 'property', text: '--bonus-glow', line: 2 },
    { kind: 'property', text: '--accent', line: 2 },
    { kind: 'selector', text: '@media (max-width: 600px)', line: 3 },
    { kind: 'selector', text: '.chore-card', line: 3 },
  ]);
});
