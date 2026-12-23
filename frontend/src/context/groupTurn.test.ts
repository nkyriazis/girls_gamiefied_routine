import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backToBoard, hideResults, loadHiddenResults, mayAnswer, resultsHidden, turnLine, turnSoundDue } from './groupTurn.ts';
import type { View } from './kidView.ts';

const device = { id: 'd', kind: 'kid' as const, userId: 'u1', label: 'android', createdAt: 'a', lastSeenAt: 'a' };
const her: View = { mode: 'kid', userId: 'u1', device };
const all: View = { mode: 'all', device: null };
const memory = (start: Record<string, string> = {}) => {
  const data = { ...start };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
};

test('on her device she answers only on her turn; every other screen answers for whoever is on turn', () => {
  assert.equal(mayAnswer(her, 'u1'), true);
  assert.equal(mayAnswer(her, 'u2'), false);
  assert.equal(mayAnswer(her, undefined), false);
  assert.equal(mayAnswer(all, 'u2'), true);
  assert.equal(mayAnswer({ mode: 'all', device: { ...device, kind: 'shared' } }, 'u1'), true);
});

test('the line: hers on her turn, who plays while she waits, none on other screens', () => {
  assert.deepEqual(turnLine(her, 'u1', 'Α'), { text: 'Η σειρά σου!', waiting: false });
  assert.deepEqual(turnLine(her, 'u2', 'Β'), { text: 'Τώρα παίζει: Β. Περίμενε τη σειρά σου.', waiting: true });
  assert.equal(turnLine(all, 'u2', 'Β'), null);
  assert.equal(turnLine(her, undefined, undefined), null);
});

test('the sound: once, when the turn comes to her; not at load, not for the other\'s answers', () => {
  assert.equal(turnSoundDue(her, 'u2', 'u1'), true);
  assert.equal(turnSoundDue(her, 'u1', 'u1'), false, 'the same turn again (any STATE)');
  assert.equal(turnSoundDue(her, 'u1', 'u2'), false, 'her answer: nothing sounds');
  assert.equal(turnSoundDue(her, 'u2', 'u2'), false);
  assert.equal(turnSoundDue(her, undefined, 'u1'), false, 'a page that loads on her turn is silent');
  assert.equal(turnSoundDue(all, 'u2', 'u1'), false, 'other screens: as today');
});

test('results taken off her device are remembered by game id, bounded, and only hide on her device', () => {
  const store = memory();
  let list = loadHiddenResults(store);
  assert.deepEqual(list, []);
  list = hideResults(list, 'g1', store);
  assert.deepEqual(loadHiddenResults(store), ['g1']);
  assert.equal(resultsHidden(her, { id: 'g1', completedAt: 'x' }, list), true);
  assert.equal(resultsHidden(her, { id: 'g2', completedAt: 'x' }, list), false);
  assert.equal(resultsHidden(her, { id: 'g1' }, list), false, 'a running game is never hidden');
  assert.equal(resultsHidden(all, { id: 'g1', completedAt: 'x' }, list), false, 'another screen still shows it');
  for (let i = 0; i < 40; i++) list = hideResults(list, `x${i}`, store);
  assert.equal(list.length, 20);
  assert.equal(list.at(-1), 'x39');
  assert.deepEqual(hideResults(['a', 'b'], 'a', memory()), ['b', 'a'], 'the same game twice counts once');
});

test('storage that fails or holds junk never throws', () => {
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
  assert.deepEqual(loadHiddenResults(broken), []);
  assert.deepEqual(hideResults([], 'g', broken), ['g'], 'kept for this page');
  assert.deepEqual(loadHiddenResults(memory({ groupGameResultsHidden: 'not json' })), []);
  assert.deepEqual(loadHiddenResults(memory({ groupGameResultsHidden: '{"a":1}' })), []);
  assert.deepEqual(loadHiddenResults(memory({ groupGameResultsHidden: '["a",5,"b"]' })), ['a', 'b']);
});

test('«Επιστροφή στο Ταμπλό» hides here on her device and closes for all elsewhere', () => {
  assert.equal(backToBoard(her), 'hide-here');
  assert.equal(backToBoard(all), 'close-for-all');
});
