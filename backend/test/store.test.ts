import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '../src/store';
import { DeedInstance, ExerciseAssignment, ExerciseSession, StateSnapshot } from '../../shared/types';
import { tempDir, uuid } from './helpers';

function openStore() {
  const file = path.join(tempDir(), 'test.db');
  return { file, store: new Store(file) };
}

/** Undo #146's migration on a closed database: the deeds' table as it was before, chore_instances. */
function beforeDeeds(raw: DatabaseSync): void {
  raw.exec(`ALTER TABLE deed_instances RENAME COLUMN deedId TO choreId; ALTER TABLE deed_instances RENAME TO chore_instances;
    DROP INDEX deed_instances_status; CREATE INDEX chore_instances_status ON chore_instances (status);`);
}

/** What piserve's database holds before #146: deeds in chore_instances, and a log that names them as chores. */
const OLD_DEEDS = {
  rows: [
    { id: uuid(3), choreId: 'chore-dishes', status: 'confirmed', availableAt: 'a', expiresAt: 'b', claimedBy: 'u1', claimedAt: 'c',
      attemptedAt: 'd', confirmedAt: 'e', rejectedAt: null, starsAwarded: 7 },
    { id: uuid(1), choreId: 'school-lunch', status: 'available', availableAt: 'a', expiresAt: 'b', claimedBy: null, claimedAt: null,
      attemptedAt: null, confirmedAt: null, rejectedAt: null, starsAwarded: null },
    { id: uuid(2), choreId: 'homework-early', status: 'attempted', availableAt: 'a', expiresAt: 'b', claimedBy: 'u2', claimedAt: 'c',
      attemptedAt: 'd', confirmedAt: null, rejectedAt: null, starsAwarded: null },
  ],
  logs: [
    { id: 'l1', timestamp: '2026-11-01T08:00:00.000Z', type: 'CHORE_AVAILABLE', details: { choreId: 'chore-dishes', instanceId: uuid(3), expiresAt: 'b' } },
    { id: 'l2', timestamp: '2026-11-01T09:00:00.000Z', type: 'CHORE_CONFIRMED', details: { instanceId: uuid(3), choreId: 'chore-dishes', userId: 'u1', starsAwarded: 7 } },
    { id: 'l3', timestamp: '2026-11-01T10:00:00.000Z', type: 'CHORE_CLEANUP', details: { removed: 2, remaining: 3 } },
    { id: 'l4', timestamp: '2026-11-01T11:00:00.000Z', type: 'CONFIG_SAVED', details: { file: 'data.json', changed: ['chores'], choreId: 'x' } },
  ],
  /** Write them into a database already taken back before #146; the rows' ids and rowids, in rowid order. */
  write(raw: DatabaseSync) {
    const insert = raw.prepare(`INSERT INTO chore_instances (id, choreId, status, availableAt, expiresAt, claimedBy, claimedAt, attemptedAt,
      confirmedAt, rejectedAt, starsAwarded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const r of OLD_DEEDS.rows) insert.run(...Object.values(r));
    const log = raw.prepare('INSERT INTO action_logs (id, timestamp, type, details) VALUES (?, ?, ?, ?)');
    for (const l of OLD_DEEDS.logs) log.run(l.id, l.timestamp, l.type, JSON.stringify(l.details));
    return raw.prepare('SELECT id, rowid FROM chore_instances ORDER BY rowid').all();
  },
  /** The rows as the store reads them after the migration: deedId for choreId, no NULLs. */
  migrated() {
    return OLD_DEEDS.rows.map(({ choreId, ...r }) => Object.fromEntries(Object.entries({ ...r, deedId: choreId }).filter(([, v]) => v !== null)));
  },
};

test('records round-trip exactly, including optional, boolean and JSON fields', () => {
  const { store } = openStore();
  const chore: DeedInstance = {
    id: uuid(1), deedId: 'c1', status: 'claimed', availableAt: 'a', expiresAt: 'b', claimedBy: 'u1', claimedAt: 'c'
  };
  const session: ExerciseSession = {
    id: uuid(2), playerIds: ['u1', 'u2'], categories: [], totalRounds: 2, currentRound: 1, questionsPerRound: 3,
    currentQuestionIndex: 0, exerciseIds: ['e1'], answers: { u1: [{ exerciseId: 'e1', status: 'correct', answeredAt: 'x', earnedStars: 2 }] },
    startedAt: 's', totalStarsEarned: { u1: 2 }
  };
  store.deedInstances.put(chore);
  store.exerciseSessions.put(session);
  store.taskExecutions.put({ id: uuid(3), executionId: uuid(4), taskId: 't', duration: 0, isOnTime: false, completedAt: 'z' });
  // A problem with a step shown worked (#68), and a row with none: no `shown` at all, as rows from before
  const shown: ExerciseAssignment = {
    id: uuid(5), userId: 'u1', exerciseId: 'p', date: '2026-10-08', status: 'completed', attempts: 9, assignedAt: 'a',
    completedAt: 'b', starsAwarded: 1, stepIndex: 5, mistakes: [1, 0, 0, 3, 0], extra: true, shown: [3]
  };
  const { shown: _none, ...plain } = { ...shown, id: uuid(6) };
  // A retry of a step shown worked (#136): it names the assignment it retries
  const retry: ExerciseAssignment = { ...plain, id: uuid(7), extra: false, retryOf: uuid(5) };
  store.exerciseAssignments.put(shown);
  store.exerciseAssignments.put(plain);
  store.exerciseAssignments.put(retry);

  assert.deepEqual(store.deedInstances.get(uuid(1)), chore);
  assert.deepEqual(store.exerciseSessions.get(uuid(2)), session);
  assert.equal(store.taskExecutions.get(uuid(3))?.isOnTime, false);
  assert.deepEqual(store.exerciseAssignments.get(uuid(5)), shown);
  assert.deepEqual(store.exerciseAssignments.get(uuid(6)), plain);
  assert.deepEqual(store.exerciseAssignments.get(uuid(7)), retry);
  assert.equal(store.deedInstances.get('missing'), undefined);
});

test('a database from before #136 gains retryOf: its rows read as no retry', () => {
  const { file, store } = openStore();
  const row: ExerciseAssignment = { id: uuid(1), userId: 'u1', exerciseId: 'p', date: '2026-10-07', status: 'completed', attempts: 1, assignedAt: 'a', shown: [0] };
  store.exerciseAssignments.put(row);
  store.close();
  // Back to the version before the column, as piserve's database is
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  // (three migrations back: #136's column, the lessons' table after it, and #146's deeds)
  beforeDeeds(raw);
  raw.exec(`ALTER TABLE exercise_assignments DROP COLUMN retryOf; DROP TABLE lesson_runs; PRAGMA user_version = ${version - 3}`);
  raw.close();

  const reopened = new Store(file);
  assert.deepEqual(reopened.exerciseAssignments.get(uuid(1)), row);
  reopened.exerciseAssignments.put({ ...row, id: uuid(2), retryOf: uuid(1) });
  assert.equal(reopened.exerciseAssignments.get(uuid(2))?.retryOf, uuid(1));
  reopened.close();
});

test('a database from before the lessons gains lesson_runs, and its rows stay', () => {
  const { file, store } = openStore();
  const row: ExerciseAssignment = { id: uuid(1), userId: 'u1', exerciseId: 'p', date: '2026-10-07', status: 'completed', attempts: 1, assignedAt: 'a' };
  store.exerciseAssignments.put(row);
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  beforeDeeds(raw);
  raw.exec(`DROP TABLE lesson_runs; PRAGMA user_version = ${version - 2}`);
  raw.close();

  const reopened = new Store(file);
  assert.deepEqual(reopened.exerciseAssignments.get(uuid(1)), row);
  const run = { id: 'u1:l', userId: 'u1', lessonId: 'l', stop: 3, mistakes: { 2: 1 }, paid: [0], startedAt: 'a', updatedAt: 'b', round: 1 };
  reopened.lessonRuns.put(run);
  assert.deepEqual(reopened.lessonRuns.get('u1:l'), run);
  reopened.close();
});

// #146: a chore and an achievement are both deeds. piserve's database holds its deeds under the old names, in
// a table and a log: after the migration every row is in deed_instances, unchanged but for deedId, in its rowid
// (the snapshot reads by rowid, #98), and the log names them the new way; nothing else in the log moves.
test('a database from before #146 moves its deeds to deed_instances row by row, and its log says DEED_', () => {
  const { file, store } = openStore();
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  beforeDeeds(raw);
  raw.exec(`PRAGMA user_version = ${version - 1}`);
  const rowids = OLD_DEEDS.write(raw);
  raw.close();

  const reopened = new Store(file);
  const byId = (a: Record<string, unknown>, b: Record<string, unknown>) => String(a.id).localeCompare(String(b.id));
  assert.deepEqual(reopened.deedInstances.all().map(i => ({ ...i })).sort(byId), OLD_DEEDS.migrated().sort(byId), 'every row, every field');
  assert.deepEqual(reopened.snapshot().deedInstances.map(i => i.id), OLD_DEEDS.rows.map(r => r.id), 'in the order they were written');
  const [l1, l2, l3, l4] = OLD_DEEDS.logs;
  assert.deepEqual(reopened.recentLogs(10).reverse(), [
    { ...l1, type: 'DEED_AVAILABLE', details: { deedId: 'chore-dishes', instanceId: uuid(3), expiresAt: 'b' } },
    { ...l2, type: 'DEED_CONFIRMED', details: { instanceId: uuid(3), deedId: 'chore-dishes', userId: 'u1', starsAwarded: 7 } },
    { ...l3, type: 'DEED_CLEANUP' },
    l4, // not about a deed: as it was
  ]);
  // And the table works under its new name
  reopened.deedInstances.put({ id: uuid(4), deedId: 'chore-vacuum', status: 'available', availableAt: 'a', expiresAt: 'b' });
  assert.equal(reopened.deedInstances.all("status = 'available'").length, 2);
  reopened.close();
  const after = new DatabaseSync(file);
  assert.deepEqual(after.prepare(`SELECT id, rowid FROM deed_instances WHERE id != '${uuid(4)}' ORDER BY rowid`).all(), rowids, 'each row keeps its rowid');
  after.close();
});

test('hasHistory: a new database has none; any star, run, log or seen tour is history', () => {
  const { store } = openStore();
  assert.equal(store.hasHistory(), false);
  store.setMeta('legacyImportedAt', 'x');      // bookkeeping is not history
  assert.equal(store.hasHistory(), false);
  store.setStars('u1', 0);
  assert.equal(store.hasHistory(), true);

  const other = openStore().store;
  other.appendLog({ id: uuid(1), timestamp: 't', type: 'X', details: {} });
  assert.equal(other.hasHistory(), true);
});

test('put replaces, insertNew never overwrites', () => {
  const { store } = openStore();
  const spending = { id: uuid(1), userId: 'u1', rewardId: 'r', cost: 5, createdAt: 't', status: 'pending' as const };
  store.spendings.put(spending);
  store.spendings.put({ ...spending, status: 'done' });
  assert.equal(store.spendings.get(uuid(1))?.status, 'done');
  assert.equal(store.spendings.insertNew({ ...spending, status: 'revoked' }), false);
  assert.equal(store.spendings.get(uuid(1))?.status, 'done');
  assert.equal(store.spendings.count(), 1);
});

test('transactions roll back on error and nest into the outer one', () => {
  const { store } = openStore();
  store.setStars('u1', 10);
  assert.throws(() => store.transaction(() => {
    store.setStars('u1', 0);
    store.transaction(() => store.setStars('u2', 5));
    throw new Error('boom');
  }), /boom/);
  assert.deepEqual(store.allStars(), { u1: 10 });
});

test('data persists across reopening the file', () => {
  const { file, store } = openStore();
  store.setStars('u1', 42);
  store.appendLog({ id: 'l1', timestamp: '2025-01-01T00:00:00.000Z', type: 'X', details: { a: 1 } });
  store.close();

  const reopened = new Store(file);
  assert.equal(reopened.getStars('u1'), 42);
  assert.deepEqual(reopened.recentLogs(10), [{ id: 'l1', timestamp: '2025-01-01T00:00:00.000Z', type: 'X', details: { a: 1 } }]);
  reopened.close();
});

test('recentLogs returns the newest entries first', () => {
  const { store } = openStore();
  for (let i = 1; i <= 5; i++) {
    store.appendLog({ id: `l${i}`, timestamp: `2025-01-0${i}T00:00:00.000Z`, type: 'X', details: null });
  }
  assert.deepEqual(store.recentLogs(3).map(l => l.id), ['l5', 'l4', 'l3']);
});

test('replaceState swaps all runtime state but keeps the log', () => {
  const { store } = openStore();
  store.setStars('old', 1);
  store.routineExecutions.put({ id: uuid(9), userId: 'old', routineId: 'r', startedAt: 's', totalStars: 0 });
  store.appendLog({ id: 'l1', timestamp: 't', type: 'X', details: null });

  const state: StateSnapshot = {
    userStars: { u1: 7 },
    routineExecutions: [{ id: uuid(1), userId: 'u1', routineId: 'r', startedAt: 's', totalStars: 7, completedAt: 'c' }],
    taskExecutions: [], spendings: [], starTransfers: [], deedInstances: [], exerciseSessions: [], exerciseAssignments: []
  };
  store.replaceState(state);
  assert.deepEqual(store.snapshot(), state);
  assert.equal(store.logs.count(), 1);
});

test('constraint violations other than a duplicate id are errors, not silently dropped', () => {
  const { store } = openStore();
  const broken = { id: uuid(1), userId: 'u1' } as unknown as Parameters<typeof store.routineExecutions.put>[0];
  assert.throws(() => store.routineExecutions.insertNew(broken), /NOT NULL/);
  assert.throws(() => store.routineExecutions.put(broken), /NOT NULL/);
});

test('help tours played are remembered once, and survive a state replace', () => {
  const { store } = openStore();
  store.helpSeen.insertNew({ id: 'store@u1', seenAt: 'a' });
  assert.equal(store.helpSeen.insertNew({ id: 'store@u1', seenAt: 'b' }), false);
  store.helpSeen.insertNew({ id: 'dashboard', seenAt: 'a' });
  store.replaceState(store.snapshot());
  assert.deepEqual(store.helpSeen.all().map(h => h.id), ['store@u1', 'dashboard']);
  store.helpSeen.insertNew({ id: 'store@u12', seenAt: 'a' });
  assert.equal(store.forgetHelp('u1'), 1);
  assert.deepEqual(store.helpSeen.all().map(h => h.id), ['dashboard', 'store@u12']);
  assert.equal(store.forgetHelp(), 2);
});
