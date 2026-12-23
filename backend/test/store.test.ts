import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { writeFileSync } from 'fs';
import { createHash } from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '../src/store';
import { DeedInstance, ExerciseAssignment, GroupGame, StateSnapshot } from '../../shared/types';
import { tempDir, uuid } from './helpers';

function openStore() {
  const file = path.join(tempDir(), 'test.db');
  return { file, store: new Store(file) };
}

/** Undo #146's lessons migration (slice 5) on a closed database: a kid's place in a lesson by its old name, `stop`. */
function beforeLessons(raw: DatabaseSync): void {
  raw.exec('ALTER TABLE lesson_runs RENAME COLUMN at TO stop;');
}

/** Undo #146's group game migration (slice 4) on a closed database: the group games' table by its old name. */
function beforeGames(raw: DatabaseSync): void {
  raw.exec('ALTER TABLE group_games RENAME TO exercise_sessions;');
}

/** Undo #146's routines migration (slice 3) on a closed database with no runs: an execution and, while on screen,
 * a routine run (one per kid), as two tables under one id; the tasks done as task_executions. */
function beforeRuns(raw: DatabaseSync): void {
  raw.exec(`DROP TABLE routine_run_places; DROP TABLE routine_runs;
    CREATE TABLE routine_executions (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL, routineId TEXT NOT NULL,
      startedAt TEXT NOT NULL, totalStars INTEGER NOT NULL, completedAt TEXT
    );
    CREATE INDEX routine_executions_user ON routine_executions (userId);
    CREATE TABLE routine_runs (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL UNIQUE, routineId TEXT NOT NULL, taskIndex INTEGER NOT NULL,
      taskStartedAt TEXT NOT NULL, finishedAt TEXT, flowRunId TEXT
    );
    DROP INDEX routine_run_tasks_run;
    ALTER TABLE routine_run_tasks RENAME COLUMN runId TO executionId;
    ALTER TABLE routine_run_tasks RENAME TO task_executions;
    CREATE INDEX task_executions_execution ON task_executions (executionId);`);
}

/** Undo #146's store migration (slice 2) on a closed database: the purchases' and gifts' tables by their old names. */
function beforeStore(raw: DatabaseSync): void {
  raw.exec('ALTER TABLE purchases RENAME TO spendings; ALTER TABLE gifts RENAME TO star_transfers;');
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

/** What piserve's database holds before #146's store slice: purchases and gifts under their old tables, a log
 * that names them so, and the gift form's tour played under its old id. */
const OLD_STORE = {
  purchases: [
    { id: uuid(11), userId: 'u1', rewardId: 'rew-tv', cost: 50, createdAt: '2026-11-01T08:00:00.000Z', status: 'done', resolvedAt: '2026-11-01T09:00:00.000Z' },
    { id: uuid(10), userId: 'u2', rewardId: 'rew-sweet', cost: 30, createdAt: '2026-11-02T08:00:00.000Z', status: 'pending', resolvedAt: null },
    { id: uuid(12), userId: 'u1', rewardId: 'rew-sweet', cost: 30, createdAt: '2026-11-03T08:00:00.000Z', status: 'revoked', resolvedAt: '2026-11-03T09:00:00.000Z' },
  ],
  gifts: [
    { id: uuid(21), fromUserId: 'u2', toUserId: 'u1', amount: 5, createdAt: '2026-11-01T08:00:00.000Z', status: 'approved', resolvedAt: '2026-11-01T10:00:00.000Z' },
    { id: uuid(20), fromUserId: 'u1', toUserId: 'u2', amount: 10, createdAt: '2026-11-02T08:00:00.000Z', status: 'pending', resolvedAt: null },
  ],
  logs: [
    { id: 's1', timestamp: '2026-11-01T08:00:00.000Z', type: 'SPEND_STARS', details: { userId: 'u1', rewardId: 'rew-tv', cost: 50, newBalance: 70 } },
    { id: 's2', timestamp: '2026-11-01T09:00:00.000Z', type: 'SPENDING_DONE', details: { spendingId: uuid(11), userId: 'u1', rewardId: 'rew-tv', cost: 50 } },
    { id: 's3', timestamp: '2026-11-01T09:30:00.000Z', type: 'SPENDING_REVOKED', details: { spendingId: uuid(12), userId: 'u1', rewardId: 'rew-sweet', cost: 30 } },
    { id: 's4', timestamp: '2026-11-01T10:00:00.000Z', type: 'TRANSFER_REQUEST', details: { fromUserId: 'u2', toUserId: 'u1', amount: 5, transferId: uuid(21) } },
    { id: 's5', timestamp: '2026-11-01T10:30:00.000Z', type: 'TRANSFER_APPROVED', details: { transferId: uuid(21), fromUserId: 'u2', toUserId: 'u1', amount: 5 } },
    { id: 's6', timestamp: '2026-11-01T11:00:00.000Z', type: 'TRANSFER_REJECTED', details: { transferId: uuid(22), fromUserId: 'u1', toUserId: 'u2', amount: 3 } },
    { id: 's7', timestamp: '2026-11-01T11:30:00.000Z', type: 'TRANSFER_CANCELLED', details: { transferId: uuid(23), fromUserId: 'u1', toUserId: 'u2', amount: 2 } },
    { id: 's8', timestamp: '2026-11-01T12:00:00.000Z', type: 'AWARD_STARS', details: { userId: 'u1', amount: 5, newBalance: 75 } },
  ],
  // The gift form's tour (store-transfer) moves to its new id; her history's (store-activity) stays as it was
  // The old tables, gone after the migration
  tables: ['spendings', 'star_transfers'],
  helpSeen: ['store@u1', 'store-transfer@u1', 'store-activity@u1', 'store-transfer@u2', 'store-transferred@u1'],
  // …after the migration, sorted (another tour whose id only starts like it stays too)
  helpSeenAfter: ['store-activity@u1', 'store-gift@u1', 'store-gift@u2', 'store-transferred@u1', 'store@u1'],
  /** Write them into a database taken back before the store slice; each table's ids and rowids, in rowid order. */
  write(raw: DatabaseSync) {
    const buy = raw.prepare('INSERT INTO spendings (id, userId, rewardId, cost, createdAt, status, resolvedAt) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const r of OLD_STORE.purchases) buy.run(...Object.values(r));
    const give = raw.prepare('INSERT INTO star_transfers (id, fromUserId, toUserId, amount, createdAt, status, resolvedAt) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const r of OLD_STORE.gifts) give.run(...Object.values(r));
    const log = raw.prepare('INSERT INTO action_logs (id, timestamp, type, details) VALUES (?, ?, ?, ?)');
    for (const l of OLD_STORE.logs) log.run(l.id, l.timestamp, l.type, JSON.stringify(l.details));
    const seen = raw.prepare('INSERT INTO help_seen (id, seenAt) VALUES (?, ?)');
    for (const id of OLD_STORE.helpSeen) seen.run(id, 't');
    return {
      purchases: raw.prepare('SELECT id, rowid FROM spendings ORDER BY rowid').all(),
      gifts: raw.prepare('SELECT id, rowid FROM star_transfers ORDER BY rowid').all(),
    };
  },
};

test('records round-trip exactly, including optional, boolean and JSON fields', () => {
  const { store } = openStore();
  const chore: DeedInstance = {
    id: uuid(1), deedId: 'c1', status: 'claimed', availableAt: 'a', expiresAt: 'b', claimedBy: 'u1', claimedAt: 'c'
  };
  const game: GroupGame = {
    id: uuid(2), playerIds: ['u1', 'u2'], categories: [], totalRounds: 2, currentRound: 1, questionsPerRound: 3,
    currentQuestionIndex: 0, exerciseIds: ['e1'], answers: { u1: [{ exerciseId: 'e1', status: 'correct', answeredAt: 'x', earnedStars: 2 }] },
    startedAt: 's', totalStarsEarned: { u1: 2 }
  };
  store.deedInstances.put(chore);
  store.groupGames.put(game);
  store.routineRunTasks.put({ id: uuid(3), runId: uuid(4), taskId: 't', duration: 0, isOnTime: false, completedAt: 'z' });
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
  assert.deepEqual(store.groupGames.get(uuid(2)), game);
  assert.equal(store.routineRunTasks.get(uuid(3))?.isOnTime, false);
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
  // (eight migrations back: #136's column, the lessons' table after it, #146's deeds, its store, its routine runs,
  // its kids' routines, its group game and its lessons)
  beforeLessons(raw);
  beforeGames(raw);
  beforeRuns(raw);
  beforeStore(raw);
  beforeDeeds(raw);
  raw.exec(`ALTER TABLE exercise_assignments DROP COLUMN retryOf; ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE lesson_runs; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 11}`);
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
  beforeLessons(raw);
  beforeGames(raw);
  beforeRuns(raw);
  beforeStore(raw);
  beforeDeeds(raw);
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE lesson_runs; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 10}`);
  raw.close();

  const reopened = new Store(file);
  assert.deepEqual(reopened.exerciseAssignments.get(uuid(1)), row);
  const run = { id: 'u1:l', userId: 'u1', lessonId: 'l', at: 3, mistakes: { 2: 1 }, paid: [0], startedAt: 'a', updatedAt: 'b', round: 1 };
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
  beforeLessons(raw);
  beforeGames(raw);
  beforeRuns(raw);
  beforeStore(raw);
  beforeDeeds(raw);
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 9}`);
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

// #146 (store): a purchase and a gift by their glossary names. piserve's database holds them in spendings and
// star_transfers, with a log that names them so: after the migration every row is in purchases or gifts, every
// field as it was, in its rowid (the snapshot reads by rowid, #98); the log's entries and their ids say PURCHASE_
// and GIFT_; the gift form's played tour has its new id; and nothing else moves.
test('a database from before the store slice moves its purchases and gifts row by row, and its log and tours follow', () => {
  const { file, store } = openStore();
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  beforeLessons(raw);
  beforeGames(raw);
  beforeRuns(raw);
  beforeStore(raw);
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 8}`);
  const rowids = OLD_STORE.write(raw);
  raw.close();

  const reopened = new Store(file);
  const noNulls = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null));
  assert.deepEqual(reopened.purchases.all().map(p => ({ ...p })), OLD_STORE.purchases.map(noNulls), 'every purchase, every field, in rowid order');
  assert.deepEqual(reopened.gifts.all().map(g => ({ ...g })), OLD_STORE.gifts.map(noNulls), 'every gift, every field, in rowid order');
  assert.deepEqual(reopened.snapshot().purchases.map(p => p.id), OLD_STORE.purchases.map(p => p.id));
  const [s1, s2, s3, s4, s5, s6, s7, s8] = OLD_STORE.logs;
  assert.deepEqual(reopened.recentLogs(20).reverse(), [
    { ...s1, type: 'PURCHASE_MADE' },
    { ...s2, type: 'PURCHASE_DONE', details: { purchaseId: uuid(11), userId: 'u1', rewardId: 'rew-tv', cost: 50 } },
    { ...s3, type: 'PURCHASE_REVOKED', details: { purchaseId: uuid(12), userId: 'u1', rewardId: 'rew-sweet', cost: 30 } },
    { ...s4, type: 'GIFT_MADE', details: { fromUserId: 'u2', toUserId: 'u1', amount: 5, giftId: uuid(21) } },
    { ...s5, type: 'GIFT_APPROVED', details: { giftId: uuid(21), fromUserId: 'u2', toUserId: 'u1', amount: 5 } },
    { ...s6, type: 'GIFT_REJECTED', details: { giftId: uuid(22), fromUserId: 'u1', toUserId: 'u2', amount: 3 } },
    { ...s7, type: 'GIFT_CANCELLED', details: { giftId: uuid(23), fromUserId: 'u1', toUserId: 'u2', amount: 2 } },
    s8, // not about a purchase or a gift: as it was
  ]);
  assert.deepEqual(reopened.helpSeen.all().map(h => h.id).sort(), OLD_STORE.helpSeenAfter, 'only the gift form\'s tour moves');
  // And the tables work under their new names
  reopened.purchases.put({ id: uuid(13), userId: 'u2', rewardId: 'rew-tv', cost: 50, createdAt: 'c', status: 'pending' });
  assert.equal(reopened.purchases.all("status = 'pending'").length, 2);
  reopened.close();
  const after = new DatabaseSync(file);
  assert.deepEqual(after.prepare(`SELECT id, rowid FROM purchases WHERE id != '${uuid(13)}' ORDER BY rowid`).all(), rowids.purchases, 'each purchase keeps its rowid');
  assert.deepEqual(after.prepare('SELECT id, rowid FROM gifts ORDER BY rowid').all(), rowids.gifts, 'each gift keeps its rowid');
  assert.equal((after.prepare('SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN (?, ?)').get(...OLD_STORE.tables) as { n: number }).n, 0, 'the old tables are gone');
  after.close();
});

// #146 (routines): a routine run is one row of routine_runs from its start to its close. piserve's database holds
// each run as an execution (routine_executions: the routine's id, the stars, completedAt) plus, while it is on
// screen, a row of routine_runs under the same id (its routineId the kid's routine's, finishedAt, the task on
// screen, the flow waiting). After the migration: every run in routine_runs, every field as it was, in its rowid
// (the snapshot reads by rowid, #98), the kid's routine kept for the one on screen; its place in
// routine_run_places; the tasks done in routine_run_tasks with runId; and the log names the run `runId`.
const OLD_RUNS = {
  runs: [
    // finished; left with ✕ (no completedAt); on screen, her second task (inserted against their ids' order)
    { id: uuid(32), userId: 'u1', routineId: 'r-morning', startedAt: '2026-11-01T06:00:00.000Z', totalStars: 30, completedAt: '2026-11-01T06:20:00.000Z' },
    { id: uuid(31), userId: 'u2', routineId: 'r-evening', startedAt: '2026-11-01T18:00:00.000Z', totalStars: 5, completedAt: null },
    { id: uuid(33), userId: 'u1', routineId: 'r-morning', startedAt: '2026-11-02T06:00:00.000Z', totalStars: 10, completedAt: null },
  ],
  // The run on screen, and one with no execution (can't happen: both were written in one transaction), dropped
  onScreen: [
    { id: uuid(33), userId: 'u1', routineId: 'u1-assign-morning', taskIndex: 1, taskStartedAt: '2026-11-02T06:05:00.000Z', finishedAt: null, flowRunId: uuid(40) },
    { id: uuid(39), userId: 'u2', routineId: 'u2-assign-morning', taskIndex: 0, taskStartedAt: '2026-11-02T06:00:00.000Z', finishedAt: null, flowRunId: null },
  ],
  tasks: [
    { id: uuid(35), executionId: uuid(32), taskId: 't-brush', duration: 100, isOnTime: 1, completedAt: '2026-11-01T06:02:00.000Z' },
    { id: uuid(34), executionId: uuid(33), taskId: 't-brush', duration: 300, isOnTime: 0, completedAt: '2026-11-02T06:05:00.000Z' },
  ],
  logs: [
    { id: 'r1', timestamp: '2026-11-01T06:02:00.000Z', type: 'TASK_COMPLETE', details: { executionId: uuid(32), taskId: 't-brush', starsAwarded: 10, userId: 'u1', duration: 100, isOnTime: true } },
    { id: 'r2', timestamp: '2026-11-02T06:00:00.000Z', type: 'FLOW_ROUTINE_SKIPPED', details: { assignmentId: 'u1-assign-morning', userId: 'u1', flowRunId: uuid(40), reason: 'done-today', executionId: uuid(32) } },
    { id: 'r3', timestamp: '2026-11-02T06:01:00.000Z', type: 'ROUTINE_CLOSED', details: { runId: uuid(31), userId: 'u2', finished: false } },
    { id: 'r4', timestamp: '2026-11-02T06:02:00.000Z', type: 'X', details: { executionId: 'not a run of ours' } },
    // As an older release logged it: the run she was in
    { id: 'r5', timestamp: '2026-11-02T06:03:00.000Z', type: 'TRIGGER_ROUTINE_SKIPPED', details: { id: 'u1-assign-morning', userId: 'u1', routineId: 'r-morning', source: 'schedule:s1', existingExecutionId: uuid(33) } },
  ],
  /** Write them into a database taken back before the routines slice; the executions' ids and rowids, in rowid order. */
  write(raw: DatabaseSync) {
    const run = raw.prepare('INSERT INTO routine_executions (id, userId, routineId, startedAt, totalStars, completedAt) VALUES (?, ?, ?, ?, ?, ?)');
    for (const r of OLD_RUNS.runs) run.run(...Object.values(r));
    const screen = raw.prepare('INSERT INTO routine_runs (id, userId, routineId, taskIndex, taskStartedAt, finishedAt, flowRunId) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const r of OLD_RUNS.onScreen) screen.run(...Object.values(r));
    const task = raw.prepare('INSERT INTO task_executions (id, executionId, taskId, duration, isOnTime, completedAt) VALUES (?, ?, ?, ?, ?, ?)');
    for (const t of OLD_RUNS.tasks) task.run(...Object.values(t));
    const log = raw.prepare('INSERT INTO action_logs (id, timestamp, type, details) VALUES (?, ?, ?, ?)');
    for (const l of OLD_RUNS.logs) log.run(l.id, l.timestamp, l.type, JSON.stringify(l.details));
    return raw.prepare('SELECT id, rowid FROM routine_executions ORDER BY rowid').all();
  },
  // The old tables, gone after the migration
  tables: ['routine_executions', 'task_executions'],
};

test('a database from before the routines slice moves each run to one row of routine_runs, its place and tasks and log following', () => {
  const { file, store } = openStore();
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  beforeLessons(raw);
  beforeGames(raw);
  beforeRuns(raw);
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 7}`);
  const rowids = OLD_RUNS.write(raw);
  raw.close();

  const reopened = new Store(file);
  const [finished, left, onScreen] = OLD_RUNS.runs;
  const noNulls = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null));
  assert.deepEqual(reopened.routineRuns.all().map(r => ({ ...r })), [
    noNulls(finished), noNulls(left), { ...noNulls(onScreen), kidRoutineId: 'u1-assign-morning' },
  ], 'every run, every field, in rowid order; the one on screen knows its kid\'s routine');
  assert.deepEqual(reopened.routineRunPlaces.all().map(p => ({ ...p })),
    [{ id: uuid(33), taskIndex: 1, taskStartedAt: '2026-11-02T06:05:00.000Z', flowRunId: uuid(40) }], 'its place on screen; the orphan dropped');
  assert.deepEqual(reopened.routineRunTasks.all().map(t => ({ ...t })), [
    { id: uuid(35), runId: uuid(32), taskId: 't-brush', duration: 100, isOnTime: true, completedAt: '2026-11-01T06:02:00.000Z' },
    { id: uuid(34), runId: uuid(33), taskId: 't-brush', duration: 300, isOnTime: false, completedAt: '2026-11-02T06:05:00.000Z' },
  ]);
  assert.deepEqual(reopened.snapshot().routineRuns.map(r => r.id), OLD_RUNS.runs.map(r => r.id));
  const [r1, r2, r3, r4, r5] = OLD_RUNS.logs;
  assert.deepEqual(reopened.recentLogs(10).reverse(), [
    { ...r1, details: { runId: uuid(32), taskId: 't-brush', starsAwarded: 10, userId: 'u1', duration: 100, isOnTime: true } },
    { ...r2, details: { kidRoutineId: 'u1-assign-morning', userId: 'u1', flowRunId: uuid(40), reason: 'done-today', runId: uuid(32) } },
    r3, r4, // not about a run's id: as they were
    { ...r5, details: { id: 'u1-assign-morning', userId: 'u1', routineId: 'r-morning', source: 'schedule:s1', runId: uuid(33) } },
  ]);
  // One routine on screen per kid, as routine_runs.userId was UNIQUE before
  reopened.routineRuns.put({ id: uuid(36), userId: 'u1', routineId: 'r-evening', startedAt: 's', totalStars: 0 });
  assert.throws(() => reopened.routineRunPlaces.put({ id: uuid(36), taskIndex: 0, taskStartedAt: 's' }), /one routine on screen/);
  reopened.routineRuns.put({ id: uuid(37), userId: 'u2', routineId: 'r-evening', startedAt: 's', totalStars: 0 });
  reopened.routineRunPlaces.put({ id: uuid(37), taskIndex: 0, taskStartedAt: 's' });
  assert.equal(reopened.routineRunPlaces.count(), 2);
  reopened.close();
  const after = new DatabaseSync(file);
  assert.deepEqual(after.prepare(`SELECT id, rowid FROM routine_runs WHERE id IN (?, ?, ?) ORDER BY rowid`).all(...OLD_RUNS.runs.map(r => r.id)),
    rowids, 'each run keeps its rowid');
  assert.equal((after.prepare('SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN (?, ?)').get(...OLD_RUNS.tables) as { n: number }).n, 0, 'the old tables are gone');
  after.close();
});

// #146 (group game): the group game by its glossary name. piserve's database holds its games in exercise_sessions
// and a log that names them EXERCISE_SESSION_* with `sessionId`. After the migration every game is in group_games,
// every field as it was, in its rowid; the log says GROUP_GAME_* with `gameId`, and a STATE_REPLACED's `changed`
// lists `groupGames`; nothing else in the log moves. The snapshot's key is new, so the state's version after the
// migration is not the one before it (an editor left open across the deploy gets one 409 and reloads); but it is
// stable after it: the rows keep their rowids, so an untouched state hashes the same on every read and reopen (#98).
const OLD_GAMES = {
  rows: [
    // finished and closed; finished, results on screen; running (inserted against their ids' order)
    { id: uuid(62), playerIds: ['u1', 'u2'], categories: ['Γλώσσα'], totalRounds: 1, currentRound: 1, questionsPerRound: 1, currentQuestionIndex: 1,
      exerciseIds: ['lang-tf-1'], answers: { u1: [{ exerciseId: 'lang-tf-1', status: 'correct', answeredAt: 'a', earnedStars: 1 }], u2: [] },
      startedAt: '2026-11-01T17:00:00.000Z', completedAt: '2026-11-01T17:05:00.000Z', totalStarsEarned: { u1: 1, u2: 0 }, dismissedAt: '2026-11-01T17:06:00.000Z' },
    { id: uuid(61), playerIds: ['u2'], categories: [], totalRounds: 2, currentRound: 2, questionsPerRound: 1, currentQuestionIndex: 1,
      exerciseIds: ['math-mc-1', 'lang-tf-1'], answers: { u2: [] }, startedAt: '2026-11-02T17:00:00.000Z', completedAt: '2026-11-02T17:04:00.000Z',
      totalStarsEarned: { u2: 2 }, dismissedAt: null },
    { id: uuid(63), playerIds: ['u1', 'u2'], categories: ['Μαθηματικά'], totalRounds: 1, currentRound: 1, questionsPerRound: 2, currentQuestionIndex: 0,
      exerciseIds: ['math-mc-1', 'math-tp-1'], answers: { u1: [], u2: [] }, startedAt: '2026-11-03T17:00:00.000Z', completedAt: null,
      totalStarsEarned: { u1: 0, u2: 0 }, dismissedAt: null },
  ],
  logs: [
    { id: 'g1', timestamp: '2026-11-01T17:00:00.000Z', type: 'EXERCISE_SESSION_START', details: { sessionId: uuid(62), players: ['u1', 'u2'], categories: ['Γλώσσα'] } },
    { id: 'g2', timestamp: '2026-11-01T17:05:00.000Z', type: 'EXERCISE_SESSION_COMPLETE', details: { sessionId: uuid(62), totalStars: { u1: 1, u2: 0 } } },
    { id: 'g3', timestamp: '2026-11-02T08:00:00.000Z', type: 'STATE_REPLACED', details: { source: 'advanced', stars: {}, changed: ['exerciseSessions', 'purchases'], cleared: { flowRuns: 0, routineRuns: 0 } } },
    { id: 'g4', timestamp: '2026-11-02T09:00:00.000Z', type: 'X', details: { sessionId: 'not a game of ours' } },
  ],
  /** Write them into a database taken back before the group game slice; the games' ids and rowids, in rowid order. */
  write(raw: DatabaseSync) {
    const json = new Set(['playerIds', 'categories', 'exerciseIds', 'answers', 'totalStarsEarned']);
    const keys = Object.keys(OLD_GAMES.rows[0]);
    const insert = raw.prepare(`INSERT INTO exercise_sessions (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`);
    for (const r of OLD_GAMES.rows) insert.run(...Object.entries(r).map(([k, v]) => (json.has(k) ? JSON.stringify(v) : v) as string | number | null));
    const log = raw.prepare('INSERT INTO action_logs (id, timestamp, type, details) VALUES (?, ?, ?, ?)');
    for (const l of OLD_GAMES.logs) log.run(l.id, l.timestamp, l.type, JSON.stringify(l.details));
    return raw.prepare('SELECT id, rowid FROM exercise_sessions ORDER BY rowid').all();
  },
  // The old table, gone after the migration
  table: 'exercise_sessions',
};

test('a database from before the group game slice moves each game to group_games row by row, its log following, and its version holds after', () => {
  const { file, store } = openStore();
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  beforeLessons(raw);
  beforeGames(raw);
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 5}`);
  const rowids = OLD_GAMES.write(raw);
  raw.close();

  const reopened = new Store(file);
  const noNulls = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null));
  assert.deepEqual(reopened.groupGames.all().map(g => ({ ...g })), OLD_GAMES.rows.map(noNulls), 'every game, every field, in rowid order');
  assert.deepEqual(reopened.snapshot().groupGames.map(g => g.id), OLD_GAMES.rows.map(r => r.id));
  const [g1, g2, g3, g4] = OLD_GAMES.logs;
  assert.deepEqual(reopened.recentLogs(10).reverse(), [
    { ...g1, type: 'GROUP_GAME_START', details: { gameId: uuid(62), players: ['u1', 'u2'], categories: ['Γλώσσα'] } },
    { ...g2, type: 'GROUP_GAME_COMPLETE', details: { gameId: uuid(62), totalStars: { u1: 1, u2: 0 } } },
    { ...g3, details: { ...g3.details, changed: ['groupGames', 'purchases'] } },
    g4, // not about a group game: as it was
  ]);
  // The state's version after the migration: the same on every read, and after a reopen
  const stateVersion = (s: Store) => createHash('sha256').update(JSON.stringify(s.snapshot())).digest('hex').slice(0, 12);
  const after = stateVersion(reopened);
  assert.equal(stateVersion(reopened), after);
  // And the table works under its new name
  reopened.groupGames.put({ ...noNulls(OLD_GAMES.rows[2]) as unknown as GroupGame, currentQuestionIndex: 1 });
  reopened.groupGames.put(noNulls(OLD_GAMES.rows[2]) as unknown as GroupGame); // back as it was
  assert.equal(stateVersion(reopened), after, 'an update keeps its rowid, so the version holds');
  reopened.close();
  const again = new Store(file);
  assert.equal(stateVersion(again), after, 'and after a reopen');
  again.close();
  const db = new DatabaseSync(file);
  assert.deepEqual(db.prepare('SELECT id, rowid FROM group_games ORDER BY rowid').all(), rowids, 'each game keeps its rowid');
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM sqlite_master WHERE name = ?').get(OLD_GAMES.table) as { n: number }).n, 0, 'the old table is gone');
  db.close();
});

// #146 (lessons): a kid's place in a lesson by the glossary's names. piserve's database holds lesson_runs with `stop`,
// and a log with LESSON_RESTARTED, LESSON_WRONG { stop } and LESSON_FINISHED { profile }. After the migration every
// row is as it was, `at` for `stop`, in its rowid, `round` untouched; the log says LESSON_REPLAYED, `at` and `path`;
// nothing else in the log moves.
const OLD_LESSONS = {
  rows: [
    // in the middle of a lesson; replayed once and back at its start (inserted against their ids' order)
    { id: 'u2:geografia-e-13', userId: 'u2', lessonId: 'geografia-e-13', stop: 7, mistakes: { 5: 1 }, paid: [3], choices: { mode: 'read' },
      startedAt: '2026-11-20T17:00:00.000Z', updatedAt: '2026-11-20T17:09:00.000Z', completedAt: null, round: 1 },
    { id: 'u1:istoria-e-14', userId: 'u1', lessonId: 'istoria-e-14', stop: 0, mistakes: {}, paid: [3, 8, 33], choices: { mode: 'listen' },
      startedAt: '2026-11-25T19:40:00.000Z', updatedAt: '2026-11-25T20:08:00.000Z', completedAt: '2026-11-25T20:07:03.984Z', round: 2 },
  ],
  logs: [
    { id: 'l1', timestamp: '2026-11-25T19:50:00.000Z', type: 'LESSON_WRONG', details: { lessonId: 'istoria-e-14', userId: 'u1', stop: 5, tries: 1 } },
    { id: 'l2', timestamp: '2026-11-25T20:07:03.984Z', type: 'LESSON_FINISHED', details: { lessonId: 'istoria-e-14', userId: 'u1', profile: 'adhd', round: 1, mistakes: { 5: 1 } } },
    { id: 'l3', timestamp: '2026-11-25T20:08:00.000Z', type: 'LESSON_RESTARTED', details: { lessonId: 'istoria-e-14', userId: 'u1', round: 2 } },
    { id: 'l4', timestamp: '2026-11-25T20:09:00.000Z', type: 'X', details: { stop: 1, profile: 'not a lesson of ours' } },
  ],
  /** Write them into a database taken back before the lessons slice; the rows' ids and rowids, in rowid order. */
  write(raw: DatabaseSync) {
    const json = new Set(['mistakes', 'paid', 'choices']);
    const keys = Object.keys(OLD_LESSONS.rows[0]);
    const insert = raw.prepare(`INSERT INTO lesson_runs (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`);
    for (const r of OLD_LESSONS.rows) insert.run(...Object.entries(r).map(([k, v]) => (json.has(k) ? JSON.stringify(v) : v) as string | number | null));
    const log = raw.prepare('INSERT INTO action_logs (id, timestamp, type, details) VALUES (?, ?, ?, ?)');
    for (const l of OLD_LESSONS.logs) log.run(l.id, l.timestamp, l.type, JSON.stringify(l.details));
    return raw.prepare('SELECT id, rowid FROM lesson_runs ORDER BY rowid').all();
  },
};

test('a database from before the lessons slice keeps each lesson place row by row as `at`, its log following', () => {
  const { file, store } = openStore();
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  beforeLessons(raw);
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 4}`);
  const rowids = OLD_LESSONS.write(raw);
  raw.close();

  const reopened = new Store(file);
  const migrated = OLD_LESSONS.rows.map(({ stop, completedAt, ...r }) => ({ ...r, at: stop, ...(completedAt === null ? {} : { completedAt }) }));
  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  assert.deepEqual(reopened.lessonRuns.all().map(r => ({ ...r })).sort(byId), migrated.sort(byId), 'every place, every field');
  const [l1, l2, l3, l4] = OLD_LESSONS.logs;
  assert.deepEqual(reopened.recentLogs(10).reverse(), [
    { ...l1, details: { lessonId: 'istoria-e-14', userId: 'u1', at: 5, tries: 1 } },
    { ...l2, details: { lessonId: 'istoria-e-14', userId: 'u1', path: 'adhd', round: 1, mistakes: { 5: 1 } } },
    { ...l3, type: 'LESSON_REPLAYED' },
    l4, // not about a lesson: as it was
  ]);
  reopened.close();
  const db = new DatabaseSync(file);
  assert.deepEqual(db.prepare('SELECT id, rowid FROM lesson_runs ORDER BY rowid').all(), rowids, 'each place keeps its rowid');
  db.close();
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
  const purchase = { id: uuid(1), userId: 'u1', rewardId: 'r', cost: 5, createdAt: 't', status: 'pending' as const };
  store.purchases.put(purchase);
  store.purchases.put({ ...purchase, status: 'done' });
  assert.equal(store.purchases.get(uuid(1))?.status, 'done');
  assert.equal(store.purchases.insertNew({ ...purchase, status: 'revoked' }), false);
  assert.equal(store.purchases.get(uuid(1))?.status, 'done');
  assert.equal(store.purchases.count(), 1);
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
  store.routineRuns.put({ id: uuid(9), userId: 'old', routineId: 'r', startedAt: 's', totalStars: 0 });
  store.routineRunPlaces.put({ id: uuid(9), taskIndex: 0, taskStartedAt: 's' });
  store.appendLog({ id: 'l1', timestamp: 't', type: 'X', details: null });

  const state: StateSnapshot = {
    userStars: { u1: 7 },
    routineRuns: [{ id: uuid(1), userId: 'u1', routineId: 'r', kidRoutineId: 'a1', startedAt: 's', totalStars: 7, completedAt: 'c' }],
    routineRunTasks: [], purchases: [], gifts: [], deedInstances: [], groupGames: [], exerciseAssignments: []
  };
  store.replaceState(state);
  assert.deepEqual(store.snapshot(), state);
  assert.equal(store.routineRunPlaces.count(), 0, 'nothing stays on screen');
  assert.equal(store.logs.count(), 1);
});

test('constraint violations other than a duplicate id are errors, not silently dropped', () => {
  const { store } = openStore();
  const broken = { id: uuid(1), userId: 'u1' } as unknown as Parameters<typeof store.routineRuns.put>[0];
  assert.throws(() => store.routineRuns.insertNew(broken), /NOT NULL/);
  assert.throws(() => store.routineRuns.put(broken), /NOT NULL/);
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

/** A flow on screen before the kids' routines slice: at its alarm, its routine action and step in v2's shape; and
 * log entries that name a kid's routine the old way. */
const OLD_FLOW_RUN = {
  alarm: { type: 'alarm', props: { title: 'Ώρα για ξύπνημα!', icon: '⏰' } },
  write(raw: DatabaseSync) {
    const steps = [OLD_FLOW_RUN.alarm, { type: 'parallel', actions: [{ type: 'routine', userId: 'u1', routineId: 'a1' }, { type: 'flow', flowId: 'later' }] },
      { type: 'routine', routineId: 'a2' }];
    raw.prepare('INSERT INTO flow_runs (id, flowId, steps, stepIndex, parentRunId, startedAt, stepStartedAt) VALUES (?, ?, ?, 0, NULL, ?, ?)')
      .run(uuid(50), 'morning', JSON.stringify(steps), new Date().toISOString(), new Date().toISOString());
    const log = raw.prepare('INSERT INTO action_logs (id, timestamp, type, details) VALUES (?, ?, ?, ?)');
    log.run('k1', '2026-11-01T06:00:00.000Z', 'FLOW_ROUTINE_SKIPPED', JSON.stringify({ assignmentId: 'a1', userId: 'u1', flowRunId: uuid(50), reason: 'done-today', runId: uuid(51) }));
    log.run('k2', '2026-11-01T07:00:00.000Z', 'CONFIG_SAVED', JSON.stringify({ file: 'data.json', source: 'form', route: '/api/admin/data', changed: ['routines', 'routineAssignments'] }));
    log.run('k3', '2026-11-01T08:00:00.000Z', 'X', JSON.stringify({ assignmentId: 'an exercise\'s' }));
  },
};

// #146 (kids' routines): data.json v3 names a kid's routine `kidRoutineId` in a flow (configMigrations.ts). A flow
// on screen holds a copy of its steps from when it started, so one waiting at its alarm through the deploy holds
// the old shape after it. MIGRATIONS[14] renames them the same way, so dismissing that alarm starts her routine;
// the log's FLOW_ROUTINE_SKIPPED and CONFIG_* entries follow.
test('a flow on screen from before the kids\' routines slice, at its alarm: its steps are renamed, and dismissing it starts her routine', () => {
  const dir = tempDir();
  const file = path.join(dir, 'routine.db');
  const old = new Store(file);
  old.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  beforeLessons(raw);
  beforeGames(raw);
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE exam_sheets; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 6}`);
  OLD_FLOW_RUN.write(raw);
  raw.close();
  const { alarm } = OLD_FLOW_RUN;

  // The server starts on it: the database migrates, data.json (v3) names the same ids
  const icon = { type: 'emoji', value: 'x' };
  writeFileSync(path.join(dir, 'data.json'), JSON.stringify({
    schemaVersion: 3,
    users: [{ id: 'u1', name: 'Ηλέκτρα', avatar: icon, color: 'red' }, { id: 'u2', name: 'Ιφιγένεια', avatar: icon, color: 'blue' }],
    tasks: [{ id: 't1', title: 'Δόντια', icon, stars: 10 }], routines: [{ id: 'r', title: 'Πρωί', themeColor: 'red', icon }],
    routineTasks: [{ id: 'rt1', routineId: 'r', taskId: 't1', order: 1, durationSeconds: 60 }],
    kidRoutines: [{ id: 'a1', userId: 'u1', routineId: 'r' }, { id: 'a2', userId: 'u2', routineId: 'r' }],
    flows: [], schedules: [], rewards: [], settings: { timezone: 'Europe/Athens' },
  }));
  writeFileSync(path.join(dir, 'exercises.json'), JSON.stringify({ exercises: [] }));
  Object.assign(process.env, { DATA_FILE: path.join(dir, 'data.json'), EXERCISES_FILE: path.join(dir, 'exercises.json'), DB_FILE: file });
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { reloadConfig } = require('../src/config') as typeof import('../src/config');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const db = require('../src/db') as typeof import('../src/db');
  assert.equal(reloadConfig()?.type, 'updated');

  const [run] = db.store.flowRuns.all();
  assert.deepEqual(run.steps, [alarm, { type: 'parallel', actions: [{ type: 'routine', kidRoutineId: 'a1' }, { type: 'flow', flowId: 'later' }] },
    { type: 'routine', kidRoutineId: 'a2' }], 'the kid\'s routine by its name, the unread userId gone, the rest as it was');
  assert.equal(run.stepIndex, 0, 'still at its alarm');
  assert.equal(db.dismissAlarm(uuid(50), 0), true);
  assert.deepEqual(db.runsOnScreen().map(r => [r.userId, r.kidRoutineId, r.routineId, r.flowRunId]), [['u1', 'a1', 'r', uuid(50)]],
    'her routine starts after the alarm, waited for by the flow');
  assert.deepEqual(db.store.recentLogs(50).reverse().filter(l => ['k1', 'k2', 'k3'].includes(l.id)).map(l => l.details), [
    { kidRoutineId: 'a1', userId: 'u1', flowRunId: uuid(50), reason: 'done-today', runId: uuid(51) },
    { file: 'data.json', source: 'form', route: '/api/admin/data', changed: ['routines', 'kidRoutines'] },
    { assignmentId: 'an exercise\'s' }, // not about a kid's routine: as it was
  ]);
});

test('a database from before #181 gains devices and pins, and its rows stay', () => {
  const { file, store } = openStore();
  const row: ExerciseAssignment = { id: uuid(1), userId: 'u1', exerciseId: 'p', date: '2026-10-07', status: 'completed', attempts: 1, assignedAt: 'a' };
  store.exerciseAssignments.put(row);
  store.setStars('u1', 42);
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; DROP TABLE devices; DROP TABLE pins; PRAGMA user_version = ${version - 2}`);
  raw.close();

  const reopened = new Store(file);
  assert.deepEqual(reopened.exerciseAssignments.get(uuid(1)), row);
  assert.equal(reopened.getStars('u1'), 42);
  assert.equal(reopened.devices.count(), 0);
  reopened.pins.put({ id: 'parent', salt: 'aa', hash: 'bb' });
  reopened.devices.put({ id: 'd', tokenHash: 't', kind: 'kid', userId: 'u1', label: 'android', createdAt: 'a', lastSeenAt: 'a' });
  assert.equal(reopened.devices.get('d')?.userId, 'u1');
  // Neither is in the snapshot: replacing the state leaves both
  reopened.replaceState(reopened.snapshot());
  assert.equal(reopened.devices.count(), 1);
  assert.equal(reopened.pins.count(), 1);
  assert.ok(!JSON.stringify(reopened.snapshot()).includes('tokenHash'));
  reopened.close();
});

test('a database from before #181 part 2 gains flow_runs.dismissedBy and alarmFor, and its runs stay', () => {
  const { file, store } = openStore();
  store.flowRuns.put({ id: uuid(60), flowId: 'f', steps: [{ type: 'alarm', props: {} }], stepIndex: 0, startedAt: 'a' });
  store.close();
  const raw = new DatabaseSync(file);
  const { user_version: version } = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  raw.exec(`ALTER TABLE flow_runs DROP COLUMN dismissedBy; ALTER TABLE flow_runs DROP COLUMN alarmFor; PRAGMA user_version = ${version - 1}`);
  raw.close();

  const reopened = new Store(file);
  assert.equal(reopened.flowRuns.get(uuid(60))?.stepIndex, 0);
  assert.equal(reopened.flowRuns.get(uuid(60))?.dismissedBy, undefined);
  reopened.flowRuns.put({ ...reopened.flowRuns.get(uuid(60))!, dismissedBy: ['u1'] });
  assert.deepEqual(reopened.flowRuns.get(uuid(60))?.dismissedBy, ['u1']);
  assert.ok(!JSON.stringify(reopened.snapshot()).includes('dismissedBy'), 'not in the snapshot');
  reopened.close();
});
