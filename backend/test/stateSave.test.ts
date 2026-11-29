import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import { writeFileSync } from 'fs';
import path from 'path';
import { DataConfig, StateSnapshot } from '../../shared/types';
import { tempDir, uuid } from './helpers';

// State saves (#98): the Κατάσταση (JSON) editor replaces the whole runtime state. Its version is the hash
// of the snapshot the GET returned (X-State-Version), so a save from an editor opened before anything else
// changed the state (a chore confirmed, a task done) is a 409 that writes nothing, instead of silently
// undoing it. Every save is logged with what it changed (STATE_REPLACED), every refused one too.
const dir = tempDir();
const icon = { type: 'emoji' as const, value: 'x' };
const cfg: DataConfig = {
  schemaVersion: 3,
  users: [{ id: 'u1', name: 'Ηλέκτρα', avatar: icon, color: 'red' }, { id: 'u2', name: 'Ιφιγένεια', avatar: icon, color: 'blue' }],
  tasks: [], routines: [], routineTasks: [], kidRoutines: [], flows: [], schedules: [],
  rewards: [{ id: 'park', title: 'Park', cost: 10, icon }],
  deeds: [], settings: { timezone: 'Europe/Athens' }
};
writeFileSync(path.join(dir, 'data.json'), JSON.stringify(cfg));
writeFileSync(path.join(dir, 'exercises.json'), JSON.stringify({ exercises: [] }));
process.env.DATA_FILE = path.join(dir, 'data.json');
process.env.EXERCISES_FILE = path.join(dir, 'exercises.json');
process.env.DB_FILE = path.join(dir, 'routine.db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { reloadConfig } = require('../src/config') as typeof import('../src/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const db = require('../src/db') as typeof import('../src/db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { server } = require('../src/server') as typeof import('../src/server');
if (reloadConfig()?.type !== 'updated') throw new Error('test config rejected');
before(() => server.ready());
const { store } = db;

const EMPTY: StateSnapshot = {
  userStars: {}, routineRuns: [], routineRunTasks: [], purchases: [], gifts: [],
  deedInstances: [], groupGames: [], exerciseAssignments: []
};
/** u1 ⭐ 100, u2 ⭐ 20, two purchases, nothing on screen. The purchases go in against their ids' order
 * (uuid(2) first), so a snapshot sorted by id, or by anything but insertion, comes out in another order. */
function scene() {
  store.replaceState({
    ...EMPTY,
    userStars: { u1: 100, u2: 20 },
    purchases: [
      { id: uuid(2), userId: 'u2', rewardId: 'park', cost: 10, createdAt: '2026-10-01T11:00:00.000Z', status: 'pending' },
      { id: uuid(1), userId: 'u1', rewardId: 'park', cost: 10, createdAt: '2026-10-01T10:00:00.000Z', status: 'pending' },
    ],
  });
}

/** What the editor does when it opens: GET the snapshot and its version. */
async function open() {
  const res = await server.inject({ method: 'GET', url: '/api/admin/state' });
  const version = res.headers['x-state-version'];
  // Every test compares versions: a missing header would make two undefineds equal and the test pass on nothing.
  assert.equal(typeof version, 'string');
  assert.match(version as string, /^[0-9a-f]{12}$/);
  return { text: res.body, state: res.json() as StateSnapshot, version: version as string };
}
async function save(url: string, body: unknown) {
  const res = await server.inject({ method: 'POST', url, payload: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  return { status: res.statusCode, body: res.json() as Record<string, unknown> };
}
const newest = (type: string) => db.readLastLogs(200).find(l => l.type === type); // newest first
const count = (type: string) => db.readLastLogs(200).filter(l => l.type === type).length;

test('GET sends the version of exactly what it returns, and an untouched state keeps it', async () => {
  scene();
  const first = await open();
  assert.match(first.version, /^[0-9a-f]{12}$/);
  assert.equal(first.version, createHash('sha256').update(first.text).digest('hex').slice(0, 12));
  const again = await open();
  assert.equal(again.text, first.text);
  assert.equal(again.version, first.version);
});

test('the snapshot is in a fixed order: updating a record does not move it', async () => {
  scene();
  const opened = await open();
  // The first one inserted: a write that moved it (delete and insert again) would put it last
  const first = store.purchases.get(uuid(2))!;
  store.purchases.put({ ...first, status: 'done', resolvedAt: '2026-10-02T10:00:00.000Z' });
  store.purchases.put(first); // back as it was
  store.setStars('u1', 100); // the same balance, written again
  const now = await open();
  assert.deepEqual(now.state.purchases.map(s => s.id), [uuid(2), uuid(1)]); // as inserted, not by id
  assert.equal(now.version, opened.version);
});

// A routine run on screen: the run itself is history (in the snapshot), where it is on screen is not
const RUN = { id: uuid(9), userId: 'u1', routineId: 'r', kidRoutineId: 'a1', startedAt: '2026-10-01T10:00:00.000Z', totalStars: 0 };
const PLACE = { id: uuid(9), taskIndex: 0, taskStartedAt: '2026-10-01T10:00:00.000Z' };

test('things outside the snapshot do not move the version: tours played, the log, a routine on screen and its close', async () => {
  scene();
  store.routineRuns.put(RUN);
  const opened = await open();
  db.markHelpSeen(['store@u1']);
  db.logAction('X', { a: 1 });
  store.routineRunPlaces.put(PLACE); // on screen
  assert.equal((await open()).version, opened.version);
  store.routineRunPlaces.put({ ...PLACE, taskIndex: 1 }); // a step on (its task done is history: that moves it)
  assert.equal((await open()).version, opened.version);
  assert.equal(db.closeRoutine(uuid(9)), true); // closed: off screen, the run kept
  assert.equal((await open()).version, opened.version);
  assert.deepEqual(store.routineRuns.get(uuid(9)), RUN);
});

test('saving what was opened answers the same version, and the log says nothing changed', async () => {
  scene();
  const opened = await open();
  const res = await save(`/api/admin/state?version=${opened.version}&source=advanced`, opened.state);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { success: true, version: opened.version });
  assert.deepEqual(newest('STATE_REPLACED')?.details,
    { source: 'advanced', stars: {}, changed: [], cleared: { flowRuns: 0, routineRuns: 0 } });
});

test('the issue: a chore confirmed after the editor opened makes its save a 409 that writes nothing', async () => {
  scene();
  const opened = await open();
  // Parent B confirms Ηλέκτρα's chore on a phone: she gets its stars
  db.awardStars('u1', 20);
  const current = (await open()).version;
  assert.notEqual(current, opened.version);
  // Parent A changes Ιφιγένεια's balance in the editor that still says 100 for Ηλέκτρα
  const stale = await save(`/api/admin/state?version=${opened.version}&source=advanced`,
    { ...opened.state, userStars: { ...opened.state.userStars, u2: 25 } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.conflict, true);
  assert.equal(stale.body.error,
    'Η κατάσταση άλλαξε στο μεταξύ (από άλλη οθόνη ή από τα παιδιά). Φόρτωσε ξανά και κάνε την αλλαγή σου πάλι.');
  assert.deepEqual(db.stateSnapshot().userStars, { u1: 120, u2: 20 });
  assert.equal((await open()).version, current);
  assert.deepEqual(newest('STATE_REPLACE_STALE')?.details, { source: 'advanced', version: opened.version, current });
});

test('after reloading, the same change saves, and the log lists the balances it moved and what it ended', async () => {
  scene();
  store.flowRuns.put({ id: uuid(8), flowId: 'f', steps: [], stepIndex: 0, startedAt: '2026-10-01T10:00:00.000Z' });
  store.routineRuns.put(RUN);
  store.routineRunPlaces.put(PLACE);
  const opened = await open();
  // u2 20 → 25, u1 left out (→ 0), u3 new (0 → 5), and a purchase given
  const edited: StateSnapshot = {
    ...opened.state,
    userStars: { u2: 25, u3: 5 },
    purchases: opened.state.purchases.map(s => (s.id === uuid(1) ? { ...s, status: 'done' as const } : s)),
  };
  const res = await save(`/api/admin/state?version=${opened.version}&source=advanced`, edited);
  assert.equal(res.status, 200);
  assert.equal(res.body.version, (await open()).version);
  assert.notEqual(res.body.version, opened.version);
  assert.deepEqual(db.stateSnapshot(), edited);
  assert.deepEqual(newest('STATE_REPLACED')?.details, {
    source: 'advanced',
    stars: { u1: [100, 0], u2: [20, 25], u3: [0, 5] },
    changed: ['userStars', 'purchases'],
    cleared: { flowRuns: 1, routineRuns: 1 },
  });
  assert.equal(store.flowRuns.count(), 0);
  assert.equal(store.routineRunPlaces.count(), 0);
  assert.deepEqual(store.routineRuns.all(), [RUN], 'the run stays, as the snapshot saved has it');
});

test('a save without a version is not checked (scripts, curl), and is logged as api', async () => {
  scene();
  const opened = await open();
  db.awardStars('u1', 5);
  const before = count('STATE_REPLACE_STALE');
  const res = await save('/api/admin/state', { ...opened.state, userStars: { u1: 100, u2: 30 } });
  assert.equal(res.status, 200);
  assert.deepEqual(db.stateSnapshot().userStars, { u1: 100, u2: 30 });
  assert.equal(count('STATE_REPLACE_STALE'), before);
  assert.deepEqual(newest('STATE_REPLACED')?.details,
    { source: 'api', stars: { u1: [105, 100], u2: [20, 30] }, changed: ['userStars'], cleared: { flowRuns: 0, routineRuns: 0 } });
});

test('an invalid state is refused before the version is looked at, and writes nothing', async () => {
  scene();
  const opened = await open();
  const res = await save(`/api/admin/state?version=${opened.version}`, { ...opened.state, userStars: { u1: -50 } });
  assert.equal(res.status, 400);
  assert.equal((await open()).version, opened.version);
});

// #146: a snapshot saved before the rename names the deeds as chores. Pasted back in the editor, or POSTed, it
// is checked and saved in today's names, every field as it was.
/** A snapshot in the names it had before #146: `choreInstances`, each with its `choreId`. */
function beforeDeeds(state: StateSnapshot): Record<string, unknown> {
  const { deedInstances, ...rest } = state;
  return { ...rest, choreInstances: deedInstances.map(({ deedId, ...i }) => ({ ...i, choreId: deedId })) };
}

test('a snapshot from before #146 (its deeds named as chores) validates and saves in today\'s names, record by record', async () => {
  scene();
  const now = (await open()).state;
  const deed = { id: uuid(7), deedId: 'school-lunch', status: 'attempted' as const, availableAt: 'a', expiresAt: 'b', claimedBy: 'u1', claimedAt: 'c', attemptedAt: 'd' };
  const old = beforeDeeds({ ...now, deedInstances: [deed] });
  const valid = await save('/api/admin/validate-state', old);
  assert.deepEqual(valid, { status: 200, body: { valid: true } });
  const res = await save('/api/admin/state', old);
  assert.equal(res.status, 200);
  assert.deepEqual(store.snapshot().deedInstances, [deed]);
  assert.deepEqual(store.snapshot().purchases, now.purchases, 'the rest as it was');
  // A snapshot with both names is not guessed at: the schema refuses the old one
  assert.equal((await save('/api/admin/validate-state', { ...beforeDeeds(now), deedInstances: [] })).body.valid, false);
});

// #146 (store): a snapshot saved before the store's rename names its purchases `spendings` and its gifts
// `starTransfers`; one saved before slice 1 also names its deeds as chores. Either saves in today's names.
/** A snapshot in the store's names before #146's slice 2: `spendings` and `starTransfers`. */
function beforeStore(state: Record<string, unknown>): Record<string, unknown> {
  const { purchases, gifts, ...rest } = state;
  return { ...rest, spendings: purchases, starTransfers: gifts };
}

test('a snapshot in the store\'s old names, from before #146 or from slice 1 alone, saves in today\'s names', async () => {
  scene();
  const now = (await open()).state;
  const gift = { id: uuid(8), fromUserId: 'u1', toUserId: 'u2', amount: 5, createdAt: '2026-10-01T12:00:00.000Z', status: 'approved' as const, resolvedAt: '2026-10-01T13:00:00.000Z' };
  const deed = { id: uuid(7), deedId: 'school-lunch', status: 'attempted' as const, availableAt: 'a', expiresAt: 'b', claimedBy: 'u1', claimedAt: 'c', attemptedAt: 'd' };
  const today = { ...now, gifts: [gift], deedInstances: [deed] };
  for (const [what, old] of [['before #146', beforeStore(beforeDeeds(today))], ['slice 1 alone', beforeStore({ ...today })]] as const) {
    assert.deepEqual(await save('/api/admin/validate-state', old), { status: 200, body: { valid: true } }, what);
    store.replaceState(EMPTY);
    assert.equal((await save('/api/admin/state', old)).status, 200, what);
    const back = store.snapshot();
    assert.deepEqual(back.purchases, now.purchases, `${what}: every purchase, every field`);
    assert.deepEqual(back.gifts, [gift], `${what}: the gift`);
    assert.deepEqual(back.deedInstances, [deed], `${what}: the deed`);
    assert.deepEqual(Object.keys(back).sort(), Object.keys(EMPTY).sort(), `${what}: today's keys only`);
  }
  // Both names at once is not guessed at: the schema refuses the old one
  assert.equal((await save('/api/admin/validate-state', { ...beforeStore({ ...today }), gifts: [] })).body.valid, false);
});

// #146 slice 3: a snapshot saved before the routines' rename names a routine run and the tasks done in it by
// their old names (beforeRoutines). It saves in today's names, `routineRuns` and `routineRunTasks` with `runId`,
// every field as it was.
/** A snapshot in the routines' names before #146's slice 3: `routineExecutions`, `taskExecutions` with `executionId`. */
function beforeRoutines(state: StateSnapshot): Record<string, unknown> {
  const { routineRuns, routineRunTasks, ...rest } = state;
  return { ...rest, routineExecutions: routineRuns, taskExecutions: routineRunTasks.map(({ runId, ...t }) => ({ ...t, executionId: runId })) };
}

test('a snapshot in the routines\' old names saves as routine runs and their tasks', async () => {
  scene();
  const now = (await open()).state;
  const run = { ...RUN, completedAt: '2026-10-01T10:05:00.000Z', totalStars: 15 };
  const { kidRoutineId: _, ...oldRun } = run; // a snapshot from before has no kid's routine on a run
  const task = { id: uuid(10), runId: uuid(9), taskId: 't1', duration: 30, isOnTime: true, completedAt: '2026-10-01T10:00:30.000Z' };
  const old = beforeRoutines({ ...now, routineRuns: [oldRun], routineRunTasks: [task] });
  assert.deepEqual(await save('/api/admin/validate-state', old), { status: 200, body: { valid: true } });
  store.replaceState(EMPTY);
  assert.equal((await save('/api/admin/state', old)).status, 200);
  const back = store.snapshot();
  assert.deepEqual(back.routineRuns, [oldRun]);
  assert.deepEqual(back.routineRunTasks, [task]);
  assert.deepEqual(back.purchases, now.purchases, 'the rest as it was');
  assert.deepEqual(Object.keys(back).sort(), Object.keys(EMPTY).sort(), "today's keys only");
  assert.equal(db.runsOnScreen().length, 0, 'nothing of it on screen');
  // And today's snapshot keeps a run's kid's routine
  store.replaceState({ ...EMPTY, routineRuns: [run] });
  assert.deepEqual(store.snapshot().routineRuns, [run]);
});

// #146 slice 4: a snapshot saved before the group game's rename holds its games under `exerciseSessions`. It
// saves in today's name, `groupGames`, every field as it was; a snapshot with both names is not guessed at.
/** A snapshot in the group game's name before #146's slice 4: `exerciseSessions`. */
function beforeGames(state: Record<string, unknown>): Record<string, unknown> {
  const { groupGames, ...rest } = state;
  return { ...rest, exerciseSessions: groupGames };
}

test('a snapshot with the group games\' old name saves them as group games', async () => {
  scene();
  const now = (await open()).state;
  const game = {
    id: uuid(11), playerIds: ['u1', 'u2'], categories: ['Γλώσσα'], totalRounds: 1, currentRound: 1, questionsPerRound: 1, currentQuestionIndex: 1,
    exerciseIds: ['lang-tf-1'], answers: { u1: [], u2: [] }, startedAt: '2026-10-01T17:00:00.000Z', completedAt: '2026-10-01T17:05:00.000Z',
    totalStarsEarned: { u1: 1, u2: 0 }, dismissedAt: '2026-10-01T17:06:00.000Z',
  };
  const old = beforeGames({ ...now, groupGames: [game] });
  assert.deepEqual(await save('/api/admin/validate-state', old), { status: 200, body: { valid: true } });
  store.replaceState(EMPTY);
  assert.equal((await save('/api/admin/state', old)).status, 200);
  const back = store.snapshot();
  assert.deepEqual(back.groupGames, [game]);
  assert.deepEqual(back.purchases, now.purchases, 'the rest as it was');
  assert.deepEqual(Object.keys(back).sort(), Object.keys(EMPTY).sort(), "today's keys only");
  assert.ok((newest('STATE_REPLACED')?.details as { changed: string[] }).changed.includes('groupGames'), 'the log names them by today\'s key');
  assert.equal((await save('/api/admin/validate-state', { ...beforeGames({ ...now }), groupGames: [] })).body.valid, false);
});
