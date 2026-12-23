import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { User } from '@shared/types';
import { actingIds, actsHere, deliveryOf } from './delivery.ts';

const kid = (id: string) => ({ id, name: id }) as User;
const [a, b, c] = [kid('a'), kid('b'), kid('c')];

test('nobody chosen: everyone shares the screen', () => {
  const d = deliveryOf([a, b], null);
  assert.deepEqual(d, { kind: 'shared', kids: [a, b] });
  assert.deepEqual(actingIds(d), ['a', 'b']);
});

test('a face chosen: her own screen, the rest elsewhere', () => {
  const d = deliveryOf([a, b, c], 'b');
  assert.deepEqual(d, { kind: 'own', kid: b, others: [a, c] });
  assert.equal(actsHere(d, 'b'), true);
  assert.equal(actsHere(d, 'a'), false);
});

test('one player is always her own screen, alone', () => {
  assert.deepEqual(deliveryOf([a], null), { kind: 'own', kid: a, others: [] });
});

test('a chosen kid who left: shared, or the first one left', () => {
  assert.deepEqual(deliveryOf([a, b], 'gone'), { kind: 'shared', kids: [a, b] });
  assert.deepEqual(deliveryOf([b], 'a'), { kind: 'own', kid: b, others: [] });
});
