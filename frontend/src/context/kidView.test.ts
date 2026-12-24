import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dismissAs, eventShown, kidsOf, narrow, viewOf, type Narrowable, type ViewInput } from './kidView.ts';

const device = (id: string, kind: 'kid' | 'shared' | 'parent', userId?: string) =>
  ({ id, kind, userId, label: 'android', createdAt: 'a', lastSeenAt: 'a' });
const base: ViewInput = {
  hasState: true, deviceKnown: true, deviceId: 'd1', userIds: ['u1', 'u2'],
  devices: [device('d1', 'kid', 'u1'), device('d2', 'shared'), device('d3', 'parent')],
  pins: { parent: true, kids: ['u1', 'u2'] },
};

test('nothing shows before the first STATE', () => {
  assert.deepEqual(viewOf({ ...base, hasState: false }), { mode: 'wait' });
  assert.deepEqual(viewOf({ ...base, hasState: false, pins: undefined }), { mode: 'wait' });
});

test('with no parent PIN every device shows every kid, and a missing DEVICE message locks nobody out', () => {
  for (const pins of [undefined, { parent: false, kids: ['u1'] }]) {
    assert.deepEqual(viewOf({ ...base, pins, deviceKnown: false, deviceId: null }), { mode: 'all', device: null });
    assert.deepEqual(viewOf({ ...base, pins }), { mode: 'all', device: null }, 'even her device, while the PINs are off');
  }
});

test('with the PINs on, the page waits for its DEVICE message rather than flash the login', () => {
  assert.deepEqual(viewOf({ ...base, deviceKnown: false }), { mode: 'wait' });
});

test('her device shows her; a shared or parent device shows every kid; an unknown one logs in', () => {
  assert.deepEqual(viewOf(base), { mode: 'kid', userId: 'u1', device: base.devices[0] });
  assert.equal(viewOf({ ...base, deviceId: 'd2' }).mode, 'all');
  assert.equal(viewOf({ ...base, deviceId: 'd3' }).mode, 'all');
  assert.deepEqual(viewOf({ ...base, deviceId: null }), { mode: 'login' });
  assert.deepEqual(viewOf({ ...base, deviceId: 'gone' }), { mode: 'login' }, 'logged out by a parent: the next STATE no longer lists it');
});

test('a device whose kid left the config counts as not logged in', () => {
  assert.deepEqual(viewOf({ ...base, userIds: ['u2'] }), { mode: 'login' });
});

const user = (id: string) => ({ id, name: id }) as never;
const state = {
  users: [user('u1'), user('u2')],
  routineRuns: [{ id: 'r1', userId: 'u1' }, { id: 'r2', userId: 'u2' }],
  flowRuns: [{ id: 'f1', userIds: ['u1'] }, { id: 'f2', userIds: ['u2'] }, { id: 'f3', userIds: [] }, { id: 'f4', userIds: ['u1', 'u2'] }],
  exerciseAssignments: [{ id: 'a1', userId: 'u1' }, { id: 'a2', userId: 'u2' }],
  deedInstances: [
    { id: 'i1', deedId: 'all', status: 'available' }, { id: 'i2', deedId: 'u2only', status: 'available' }, { id: 'i3', deedId: 'u1only', status: 'available' },
    { id: 'i4', deedId: 'all', status: 'claimed', claimedBy: 'u1' }, { id: 'i5', deedId: 'all', status: 'claimed', claimedBy: 'u2' },
    { id: 'i6', deedId: 'u2only', status: 'attempted', claimedBy: 'u2' },
  ],
  groupGames: [{ id: 'g1', playerIds: ['u1', 'u2'] }, { id: 'g2', playerIds: ['u2'] }],
  purchases: [{ id: 'p1', userId: 'u1' }, { id: 'p2', userId: 'u2' }],
  gifts: [{ id: 't1', fromUserId: 'u1', toUserId: 'u2' }, { id: 't2', fromUserId: 'u2', toUserId: 'u1' }, { id: 't3', fromUserId: 'u2', toUserId: 'u3' }],
  lessonRuns: [{ id: 'l1', userId: 'u1' }, { id: 'l2', userId: 'u2' }],
  examSheets: [{ id: 's1', userId: 'u2' }],
  examResults: [{ userId: 'u1' }, { userId: 'u2' }],
  config: { deeds: [{ id: 'all' }, { id: 'u2only', eligibleUsers: ['u2'] }, { id: 'u1only', eligibleUsers: ['u1', 'u9'] }, ] },
} as unknown as Narrowable;
const ids = (list: unknown[]) => list.map(x => (x as { id: string }).id);

test('on her device each list is narrowed to hers, and users stays everyone', () => {
  const view = viewOf(base);
  const mine = narrow(state, view);
  assert.deepEqual(ids(mine.routineRuns), ['r1']);
  assert.deepEqual(ids(mine.flowRuns), ['f1', 'f3', 'f4'], 'an alarm for her, for everyone, or for both');
  assert.deepEqual(ids(mine.exerciseAssignments), ['a1']);
  assert.deepEqual(ids(mine.deedInstances), ['i1', 'i3', 'i4'], 'what she may take and what she has taken, never the other kid\'s');
  assert.deepEqual(ids(mine.groupGames), ['g1']);
  assert.deepEqual(ids(mine.purchases), ['p1']);
  assert.deepEqual(ids(mine.gifts), ['t1', 't2']);
  assert.deepEqual(ids(mine.lessonRuns), ['l1']);
  assert.deepEqual(mine.examSheets, []);
  assert.equal(mine.examResults.length, 1);
  assert.equal(mine.users.length, 2);
  assert.deepEqual(kidsOf(state.users, view).map(u => u.id), ['u1']);
});

test('in every other mode nothing is narrowed', () => {
  for (const view of [viewOf({ ...base, deviceId: 'd2' }), viewOf({ ...base, deviceId: 'd3' }), viewOf({ ...base, pins: undefined }), { mode: 'login' } as const]) {
    assert.equal(narrow(state, view), state);
    assert.equal(kidsOf(state.users, view).length, 2);
  }
});

test('toasts and the closed-routine notice on her device are hers only', () => {
  const mine = viewOf(base);
  const toast = (userId?: string) => ({ type: 'DEED_CONFIRMED', payload: { instanceId: 'x', deedTitle: 't', userId, starsAwarded: 1 } }) as never;
  const closed = (userId: string) => ({ type: 'ROUTINE_CLOSED_BY_PARENT', payload: { runId: 'r', userId, kidRoutineId: 'k' } }) as never;
  assert.equal(eventShown(mine, toast('u1')), true);
  assert.equal(eventShown(mine, toast('u2')), false);
  assert.equal(eventShown(mine, closed('u2')), false);
  assert.equal(eventShown(mine, closed('u1')), true);
  assert.equal(eventShown(viewOf({ ...base, deviceId: 'd2' }), toast('u2')), true, 'a shared screen hears them all');
});

test('an alarm is dismissed as her on her own device, and for everyone on every other screen (#181 part 2)', () => {
  assert.equal(dismissAs(viewOf(base)), 'u1');
  assert.equal(dismissAs(viewOf({ ...base, deviceId: 'd2' })), undefined);
  assert.equal(dismissAs(viewOf({ ...base, deviceId: 'd3' })), undefined);
  assert.equal(dismissAs(viewOf({ ...base, pins: undefined })), undefined, 'the PINs off: as before');
  assert.equal(dismissAs({ mode: 'wait' }), undefined);
});
