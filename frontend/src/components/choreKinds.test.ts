import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, openCount } from './choreKinds.ts';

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
