// npm test (frontend): a kid's history (the «📋» popup of her own screen) lists her purchases and gifts, waiting and
// done, from what STATE carries, and the «📋» button counts exactly those rows (#47, #146).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kidHistory } from './kidHistory.ts';

const icon = { type: 'emoji' as const, value: '📺' };
const rewards = [{ id: 'tv', title: 'Τηλεόραση', cost: 50, icon }];
const users = [{ id: 'u1', name: 'Ηλέκτρα' }, { id: 'u2', name: 'Ιφιγένεια' }];
const at = (h: number) => `2026-11-29T${String(h).padStart(2, '0')}:00:00.000Z`;
const buy = (id: string, userId: string, status: 'pending' | 'done' | 'revoked', created: number, resolved?: number) =>
  ({ id, userId, rewardId: 'tv', cost: 50, createdAt: at(created), status, ...(resolved ? { resolvedAt: at(resolved) } : {}) });
const give = (id: string, fromUserId: string, toUserId: string, status: 'pending' | 'approved' | 'rejected' | 'cancelled', created: number, resolved?: number) =>
  ({ id, fromUserId, toUserId, amount: 5, createdAt: at(created), status, ...(resolved ? { resolvedAt: at(resolved) } : {}) });

test('waiting first, then done, each newest first; done by when a parent decided', () => {
  const rows = kidHistory('u1', {
    purchases: [buy('p-waiting', 'u1', 'pending', 9), buy('p-given', 'u1', 'done', 1, 12), buy('p-old', 'u1', 'done', 2, 3)],
    gifts: [give('g-to-her', 'u2', 'u1', 'pending', 10), give('g-from-her', 'u1', 'u2', 'pending', 8), give('g-approved', 'u2', 'u1', 'approved', 4, 11)],
    rewards, users,
  });
  assert.deepEqual(rows.map(r => [r.key, r.waiting]), [
    ['gift:g-to-her', true], ['purchase:p-waiting', true], ['gift:g-from-her', true],
    ['purchase:p-given', false], ['gift:g-approved', false], ['purchase:p-old', false],
  ]);
});

test('what each row says: the reward, or the stars and the other kid; only her own waiting gift can be cancelled', () => {
  const rows = kidHistory('u1', {
    purchases: [buy('p', 'u1', 'pending', 9)],
    gifts: [give('in', 'u2', 'u1', 'pending', 8), give('out', 'u1', 'u2', 'pending', 7), give('sent', 'u1', 'u2', 'approved', 1, 2)],
    rewards, users,
  });
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  assert.deepEqual([by['purchase:p'].title, by['purchase:p'].icon, by['purchase:p'].cancelGift], ['Τηλεόραση', icon, undefined]);
  assert.deepEqual([by['gift:in'].title, by['gift:in'].icon, by['gift:in'].cancelGift], ['⭐ 5 από Ιφιγένεια', '🎁', undefined]);
  assert.deepEqual([by['gift:out'].title, by['gift:out'].icon, by['gift:out'].cancelGift], ['⭐ 5 προς Ιφιγένεια', '📤', 'out']);
  assert.deepEqual([by['gift:sent'].title, by['gift:sent'].cancelGift], ['⭐ 5 προς Ιφιγένεια', undefined], 'decided: no «Ακύρωση»');
});

test('revoked, rejected and cancelled stay out, and so do the other kids\' records', () => {
  const rows = kidHistory('u1', {
    purchases: [buy('revoked', 'u1', 'revoked', 1, 2), buy('hers', 'u2', 'pending', 3)],
    gifts: [give('rejected', 'u1', 'u2', 'rejected', 1, 2), give('cancelled', 'u2', 'u1', 'cancelled', 1, 2), give('others', 'u2', 'u3', 'pending', 1)],
    rewards, users,
  });
  assert.deepEqual(rows, []);
});

test('a kid or a reward no longer in the config: «άλλο παιδί», and the reward by a stand-in', () => {
  const rows = kidHistory('u1', {
    purchases: [buy('gone', 'u1', 'done', 1, 2)].map(p => ({ ...p, rewardId: 'gone' })),
    gifts: [give('left', 'u9', 'u1', 'approved', 1, 3)],
    rewards, users,
  });
  assert.deepEqual(rows.map(r => [r.title, r.icon]), [['⭐ 5 από άλλο παιδί', '🎁'], ['Ανταμοιβή', '❓']]);
});
