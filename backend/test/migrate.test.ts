import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { Store } from '../src/store';
import { importLegacy, verifyLegacyImport } from '../src/migrate';
import { Gift, Purchase, RoutineRun, RoutineRunTask, StateSnapshot } from '../../shared/types';
import { tempDir, uuid } from './helpers';

// A state.json from an older deployment: no group games or exercise assignments, and in the names it had before
// #146: its deeds named as chores (`choreInstances`, `choreId`), its purchases `spendings`, its gifts `starTransfers`,
// its routine runs `routineExecutions` and the tasks done in them `taskExecutions` (with `executionId`).
const legacyState: Pick<StateSnapshot, 'userStars'>
  & { routineExecutions: RoutineRun[]; taskExecutions: (Omit<RoutineRunTask, 'runId'> & { executionId: string })[] }
  & { choreInstances: unknown[]; spendings: Purchase[]; starTransfers: Gift[] } = {
  userStars: { electra: 40, iphigenia: 25 },
  routineExecutions: [{ id: uuid(1), userId: 'electra', routineId: 'r', startedAt: 's', totalStars: 30 }],
  taskExecutions: [
    { id: uuid(2), executionId: uuid(1), taskId: 't1', duration: 12, isOnTime: true, completedAt: 'c1' },
    { id: uuid(3), executionId: uuid(1), taskId: 't2', duration: 0, isOnTime: false, completedAt: 'c2' }
  ],
  spendings: [{ id: uuid(4), userId: 'electra', rewardId: 'rw', cost: 10, createdAt: 'c', status: 'done' }],
  starTransfers: [{ id: uuid(5), fromUserId: 'iphigenia', toUserId: 'electra', amount: 5, createdAt: 'c', status: 'approved', resolvedAt: 'r' }],
  choreInstances: [{ id: uuid(6), choreId: 'school-lunch', status: 'confirmed', availableAt: 'a', expiresAt: 'b', claimedBy: 'electra',
    claimedAt: 'c', attemptedAt: 'd', confirmedAt: 'e', starsAwarded: 5 }]
};
// The legacy file's purchases, gifts, routine runs and their tasks, as today's import reads them
const legacyRecords = {
  purchases: legacyState.spendings, gifts: legacyState.starTransfers, routineRuns: legacyState.routineExecutions,
  routineRunTasks: legacyState.taskExecutions.map(({ executionId, ...t }) => ({ ...t, runId: executionId })),
};
const logLines = [
  JSON.stringify({ id: 'log-1', timestamp: '2025-11-24T20:00:00.000Z', type: 'TASK_COMPLETE', details: { executionId: uuid(1), taskId: 't1', starsAwarded: 10 } }),
  JSON.stringify({ timestamp: '2025-11-24T20:01:00.000Z', type: 'NO_ID', details: {} }),
  JSON.stringify({ id: 'log-4', timestamp: '2025-11-24T20:02:00.000Z', type: 'CHORE_CONFIRMED', details: { instanceId: uuid(6), choreId: 'school-lunch', userId: 'electra', starsAwarded: 5 } }),
  JSON.stringify({ id: 'log-5', timestamp: '2025-11-24T20:03:00.000Z', type: 'SPENDING_DONE', details: { spendingId: uuid(4), userId: 'electra', rewardId: 'rw', cost: 10 } }),
  JSON.stringify({ id: 'log-6', timestamp: '2025-11-24T20:04:00.000Z', type: 'TRANSFER_REQUEST', details: { fromUserId: 'iphigenia', toUserId: 'electra', amount: 5, transferId: uuid(5) } }),
  '{"id":"log-3","timestamp":"2025-11-2', // truncated by a crash mid-append
];

function setup(state: unknown = legacyState, lines: string[] = logLines) {
  const dir = tempDir();
  const sources = { stateFile: path.join(dir, 'state.json'), logsFile: path.join(dir, 'logs.jsonl') };
  writeFileSync(sources.stateFile, JSON.stringify(state, null, 2));
  writeFileSync(sources.logsFile, lines.join('\n') + '\n');
  const store = new Store(path.join(dir, 'routine.db'));
  return { sources, store };
}

const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

test('imports every record, balance and log line, and verifies clean', () => {
  const { sources, store } = setup();
  const before = [hash(sources.stateFile), hash(sources.logsFile)];

  assert.equal(importLegacy(store, sources).imported, true);

  const snapshot = store.snapshot();
  assert.deepEqual(snapshot.userStars, legacyState.userStars);
  // The routine runs and their tasks in today's names (#146 slice 3), every field as it was
  assert.deepEqual(snapshot.routineRuns, legacyRecords.routineRuns);
  assert.deepEqual(snapshot.routineRunTasks, legacyRecords.routineRunTasks);
  assert.deepEqual(store.logs.get('log-1')?.details, { runId: uuid(1), taskId: 't1', starsAwarded: 10 });
  assert.deepEqual(snapshot.groupGames, []);
  // The deeds in today's names (#146), every other field as it was
  assert.deepEqual(snapshot.deedInstances, [{ id: uuid(6), deedId: 'school-lunch', status: 'confirmed', availableAt: 'a', expiresAt: 'b',
    claimedBy: 'electra', claimedAt: 'c', attemptedAt: 'd', confirmedAt: 'e', starsAwarded: 5 }]);
  // The purchases and gifts in today's names (#146), every field as it was
  assert.deepEqual(snapshot.purchases, legacyRecords.purchases);
  assert.deepEqual(snapshot.gifts, legacyRecords.gifts);
  assert.equal(store.logs.count(), 5);
  assert.deepEqual(store.logs.get('log-5')?.type, 'PURCHASE_DONE');
  assert.deepEqual(store.logs.get('log-5')?.details, { purchaseId: uuid(4), userId: 'electra', rewardId: 'rw', cost: 10 });
  assert.deepEqual(store.logs.get('log-6'), { id: 'log-6', timestamp: '2025-11-24T20:04:00.000Z', type: 'GIFT_MADE',
    details: { fromUserId: 'iphigenia', toUserId: 'electra', amount: 5, giftId: uuid(5) } });
  assert.deepEqual(store.logs.get('log-4'), { id: 'log-4', timestamp: '2025-11-24T20:02:00.000Z', type: 'DEED_CONFIRMED',
    details: { instanceId: uuid(6), deedId: 'school-lunch', userId: 'electra', starsAwarded: 5 } });

  const v = verifyLegacyImport(store, sources);
  assert.equal(v.ok, true);
  assert.equal(v.skippedLogLines, 1);
  assert.deepEqual(v.rows.find(r => r.name === 'routineRunTasks'), { name: 'routineRunTasks', source: 2, db: 2, missing: 0, changed: 0 });
  assert.deepEqual(v.rows.find(r => r.name === 'routineRuns'), { name: 'routineRuns', source: 1, db: 1, missing: 0, changed: 0 });
  assert.deepEqual(v.rows.find(r => r.name === 'deedInstances'), { name: 'deedInstances', source: 1, db: 1, missing: 0, changed: 0 });
  assert.deepEqual(v.rows.find(r => r.name === 'gifts'), { name: 'gifts', source: 1, db: 1, missing: 0, changed: 0 });

  // Originals are untouched
  assert.deepEqual([hash(sources.stateFile), hash(sources.logsFile)], before);
});

// #146 (group game): a state.json written while the group game was an «exercise session» holds its games under
// `exerciseSessions`, and logs.jsonl names them EXERCISE_SESSION_* with `sessionId`. They import as group games.
const legacyGames = {
  state: () => ({ ...legacyState, exerciseSessions: legacyGames.games }),
  games: [{ id: uuid(7), playerIds: ['electra', 'iphigenia'], categories: ['Γλώσσα'], totalRounds: 1, currentRound: 1, questionsPerRound: 1,
    currentQuestionIndex: 1, exerciseIds: ['lang-tf-1'], answers: { electra: [], iphigenia: [] }, startedAt: 's', completedAt: 'c',
    totalStarsEarned: { electra: 1, iphigenia: 0 } }],
  lines: [
    JSON.stringify({ id: 'log-7', timestamp: '2025-11-24T20:05:00.000Z', type: 'EXERCISE_SESSION_START', details: { sessionId: uuid(7), players: ['electra', 'iphigenia'], categories: ['Γλώσσα'] } }),
    JSON.stringify({ id: 'log-8', timestamp: '2025-11-24T20:06:00.000Z', type: 'EXERCISE_SESSION_COMPLETE', details: { sessionId: uuid(7), totalStars: { electra: 1, iphigenia: 0 } } }),
  ],
};

test('a state.json with group games under their old name imports them as group games, and its log follows', () => {
  const { sources, store } = setup(legacyGames.state(), legacyGames.lines);
  assert.equal(importLegacy(store, sources).imported, true);
  assert.deepEqual(store.snapshot().groupGames, legacyGames.games, 'every game, every field');
  assert.deepEqual(store.logs.get('log-7'), { id: 'log-7', timestamp: '2025-11-24T20:05:00.000Z', type: 'GROUP_GAME_START',
    details: { gameId: uuid(7), players: ['electra', 'iphigenia'], categories: ['Γλώσσα'] } });
  assert.deepEqual(store.logs.get('log-8'), { id: 'log-8', timestamp: '2025-11-24T20:06:00.000Z', type: 'GROUP_GAME_COMPLETE',
    details: { gameId: uuid(7), totalStars: { electra: 1, iphigenia: 0 } } });
  const v = verifyLegacyImport(store, sources);
  assert.equal(v.ok, true);
  assert.deepEqual(v.rows.find(r => r.name === 'groupGames'), { name: 'groupGames', source: 1, db: 1, missing: 0, changed: 0 });
});

test('is idempotent: a second run imports nothing and never overwrites newer state', () => {
  const { sources, store } = setup();
  importLegacy(store, sources);
  store.setStars('electra', 999); // the app moved on after the import

  const second = importLegacy(store, sources);
  assert.equal(second.imported, false);
  assert.equal(store.getStars('electra'), 999);
  assert.equal(store.routineRunTasks.count(), 2);
  assert.equal(store.logs.count(), 5);
});

test('lines without an id get a stable id, so re-reading them is a no-op', () => {
  const { sources, store } = setup();
  importLegacy(store, sources);
  const ids = store.logs.all().map(l => l.id);
  assert.match(ids[1], /^legacy-[0-9a-f]{32}$/);
  // A fresh database importing the same file assigns the same ids
  const other = setup().store;
  importLegacy(other, sources);
  assert.deepEqual(other.logs.all().map(l => l.id), ids);
});

test('an invalid state.json aborts the import without writing anything', () => {
  const { sources, store } = setup({ ...legacyState, userStars: { electra: 'lots' } });
  assert.throws(() => importLegacy(store, sources), /failed schema validation/);
  assert.equal(store.getMeta('legacy_import'), undefined);
  assert.equal(store.logs.count(), 0);
  assert.deepEqual(store.allStars(), {});
});

test('verification flags missing and altered records and balances', () => {
  const { sources, store } = setup();
  importLegacy(store, sources);
  store.routineRunTasks.deleteWhere('id = ?', uuid(2));
  store.purchases.put({ ...legacyRecords.purchases[0], status: 'revoked' });
  store.setStars('iphigenia', 0);

  const v = verifyLegacyImport(store, sources);
  assert.equal(v.ok, false);
  assert.equal(v.rows.find(r => r.name === 'routineRunTasks')?.missing, 1);
  assert.equal(v.rows.find(r => r.name === 'purchases')?.changed, 1);
  assert.deepEqual(v.stars.find(s => s.userId === 'iphigenia'), { userId: 'iphigenia', source: 25, db: 0 });
});

test('a fresh install without legacy files starts empty', () => {
  const dir = tempDir();
  const store = new Store(path.join(dir, 'routine.db'));
  const sources = { stateFile: path.join(dir, 'none.json'), logsFile: path.join(dir, 'none.jsonl') };
  assert.equal(importLegacy(store, sources).imported, true);
  assert.equal(verifyLegacyImport(store, sources).ok, true);
  assert.deepEqual(store.allStars(), {});
});
