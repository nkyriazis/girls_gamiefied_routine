import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KIND_WORDS, kindOf, openCount } from './choreKinds.ts';

const chores = [{ id: 'dishes' }, { id: 'tidy', kind: 'chore' as const }, { id: 'lunch', kind: 'achievement' as const }];
const at = (choreId: string, status: 'available' | 'claimed' | 'attempted' | 'confirmed' | 'rejected' | 'expired') => ({ choreId, status });

test('a chore with no kind is a chore', () => {
  assert.equal(kindOf({}), 'chore');
  assert.equal(kindOf({ kind: 'achievement' }), 'achievement');
});

test('each side button counts its own kind, only what is still open', () => {
  const instances = [
    at('dishes', 'available'), at('tidy', 'claimed'), at('tidy', 'confirmed'), at('dishes', 'expired'),
    at('lunch', 'attempted'), at('lunch', 'rejected'), at('gone', 'available'),
  ];
  assert.equal(openCount('chore', instances, chores), 2);
  assert.equal(openCount('achievement', instances, chores), 1);
  assert.equal(openCount('achievement', [], chores), 0);
});

// The words of each kind (#146): the only place the drawer, the parents' inbox and the chores list take them
// from. «Έξτρα» is the extra problems' word (GLOSSARY.md, Extra problem), and an achievement's _Avoid_.
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('el');
const wordsOf = (kind: keyof typeof KIND_WORDS) =>
  Object.values(KIND_WORDS[kind]).map(w => (typeof w === 'function' ? w('Ηλέκτρα') : w));

test('each kind speaks only its own glossary word, never an avoided one or the other kind\'s', () => {
  for (const w of wordsOf('achievement')) {
    assert.doesNotMatch(fold(w), /εξτρα|δραστηριοτητ|δουλει/, w);
  }
  for (const w of wordsOf('chore')) assert.doesNotMatch(fold(w), /εξτρα|δραστηριοτητ|επιτυχ|πετυχ/, w);
  assert.match(fold(KIND_WORDS.achievement.many), /^επιτυχιες$/);
  assert.match(fold(KIND_WORDS.chore.many), /^δουλειες$/);
});

test('the words, pinned: a change here is a change of the glossary\'s words, made on purpose', () => {
  assert.deepEqual(wordsOf('chore'), [
    'Δουλειά', 'Δουλειές', '🧹 Δουλειές', 'Δεν υπάρχουν διαθέσιμες δουλειές αυτή τη στιγμή.',
    'Νέες δουλειές εμφανίζονται σύμφωνα με το πρόγραμμα!', 'Ποιο παιδί το αναλαμβάνει;', 'Σε εξέλιξη',
    'Ηλέκτρα: Το έκανα! ✓', 'Δουλειά του σπιτιού', 'Η δουλειά απορρίφθηκε',
  ]);
  assert.deepEqual(wordsOf('achievement'), [
    'Επιτυχία', 'Επιτυχίες', '🌟 Επιτυχίες', 'Δεν υπάρχουν επιτυχίες τώρα.',
    'Κοίτα ξανά αργότερα!', 'Ποιο παιδί το πέτυχε;', 'Αναφέρθηκε',
    'Ηλέκτρα: Το πέτυχα! 🎉', 'Επιτυχία (σχολείο, έξω)', 'Η επιτυχία απορρίφθηκε',
  ]);
});

test('the drawer, the inbox card and the chores list write no kind word of their own', () => {
  for (const file of ['ChoresDrawer.tsx', 'parent/today/InboxCard.tsx', 'parent/settings/ChoresEditor.tsx']) {
    const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf-8');
    const strings = src.match(/(['"`])(?:(?!\1).)*\1/g) ?? [];
    for (const s of strings) assert.doesNotMatch(fold(s), /δουλει|επιτυχ|πετυχ|εξτρα|δραστηριοτητ/, `${file}: ${s}`);
  }
});
