import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'fs';
import path from 'path';
import { FUN_KINDS, FUN_RULES } from '../../shared/fun';
import { FUN_GAMES_MAX, FUN_IDLE_MINUTES, type FunLevel, type FunRules } from '../../shared/fun/types';
import { DataConfig } from '../../shared/types';
import { tempDir } from './helpers';

// The fun games (🎲): what holds for every one of them, whatever its rules (each has its own funGames-<kind>.test.ts)
const dir = tempDir();
const icon = { type: 'emoji' as const, value: 'x' };
const cfg: DataConfig = {
  schemaVersion: 3,
  users: [{ id: 'u1', name: 'Ηλέκτρα', avatar: icon, color: 'red', grade: 5 }, { id: 'u2', name: 'Ιφιγένεια', avatar: icon, color: 'blue', grade: 3 }],
  tasks: [], routines: [], routineTasks: [], kidRoutines: [], flows: [], schedules: [], rewards: [],
  settings: { timezone: 'Europe/Athens' }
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
const fun = require('../src/funGames') as typeof import('../src/funGames');
if (reloadConfig()?.type !== 'updated') throw new Error('test config rejected');
const { store } = db;

test('every game starts at every level, survives JSON, and refuses what is no move without a throw', () => {
  for (const kind of FUN_KINDS) for (const level of [1, 2, 3] as FunLevel[]) {
    const rules = FUN_RULES[kind] as FunRules<unknown>;
    const state = rules.start([{ id: 'u1', grade: 5 }, { id: 'u2', grade: 3 }], level, Math.random);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state, kind);
    assert.equal(rules.over(state), false, kind);
    const before = JSON.stringify(state);
    for (const junk of [null, 0, -1, 1.5, 'x', '', [], {}, { type: 'nope' }, [null], { index: 1e9 }, { index: -1 }, true]) {
      assert.equal(rules.move(state, 'nobody', junk, Math.random), null, `${kind}: a stranger's ${JSON.stringify(junk)}`);
      rules.move(state, 'u1', junk, Math.random);
      rules.move(state, 'u2', junk, Math.random);
    }
    assert.equal(JSON.stringify(state), before, `${kind}: move changed the state it was given`);
  }
});

test('a start the rules or the config refuse makes no game', () => {
  store.funGames.deleteWhere('1');
  assert.throws(() => fun.startFunGame('draw', ['u1'], 1), /παιδιά/);
  assert.throws(() => fun.startFunGame('pairs', ['u1', 'nobody'], 1), /nobody/);
  assert.equal(store.funGames.count(), 0);
});

test('STATE carries at most FUN_GAMES_MAX: one more drops the one touched longest ago', async () => {
  store.funGames.deleteWhere('1');
  const ids = Array.from({ length: FUN_GAMES_MAX }, (_, i) => {
    const g = fun.startFunGame('pairs', ['u1', 'u2'], 1);
    store.funGames.put({ ...g, updatedAt: new Date(Date.now() - (i + 1) * 60_000).toISOString() });
    return g.id;
  });
  const extra = fun.startFunGame('maze', ['u1'], 1);
  assert.deepEqual((await db.appState()).funGames.map(g => g.id), [extra.id, ...ids.slice(0, -1)]);
});

test('✕ takes only a finished game off, «Πάλι!» restarts it under the same id with the next kid first', () => {
  store.funGames.deleteWhere('1');
  const g = fun.startFunGame('pairs', ['u1', 'u2'], 2);
  assert.equal(fun.closeFunGame(g.id), false);
  assert.equal(fun.restartFunGame(g.id), false);
  store.funGames.put({ ...g, completedAt: new Date().toISOString() });
  assert.equal(fun.moveFunGame(g.id, 'u1', {}), false);
  assert.equal(fun.restartFunGame(g.id), true);
  const again = store.funGames.get(g.id)!;
  assert.deepEqual([again.playerIds, again.level, again.completedAt], [['u2', 'u1'], 2, undefined]);
  store.funGames.put({ ...again, completedAt: new Date().toISOString() });
  assert.equal(fun.closeFunGame(g.id), true);
  assert.equal(store.funGames.count(), 0);
});

test('a running game stops for everyone when asked, and «Πάλι!» goes on without a kid who left the config', () => {
  store.funGames.deleteWhere('1');
  const g = fun.startFunGame('maze', ['u1', 'u2'], 1);
  assert.equal(fun.closeFunGame(g.id), false);
  assert.equal(fun.closeFunGame(g.id, true), true);
  const pairs = fun.startFunGame('pairs', ['u1', 'u2'], 1);
  store.funGames.put({ ...pairs, playerIds: ['u1', 'gone'], completedAt: new Date().toISOString() });
  assert.equal(fun.restartFunGame(pairs.id), true);
  assert.deepEqual(store.funGames.get(pairs.id)!.playerIds, ['u1']);
  const draw = fun.startFunGame('draw', ['u1', 'u2'], 1);
  store.funGames.put({ ...draw, playerIds: ['u1', 'gone'], completedAt: new Date().toISOString() });
  assert.equal(fun.restartFunGame(draw.id), false);
});

test('a game nobody touches goes, and none of it is in the state snapshot', () => {
  store.funGames.deleteWhere('1');
  const before = db.stateText().version;
  const g = fun.startFunGame('pairs', ['u1'], 1);
  assert.equal(db.stateText().version, before);
  assert.equal(fun.dropIdleFunGames(), 0);
  assert.equal(fun.dropIdleFunGames(new Date(Date.parse(g.updatedAt) + (FUN_IDLE_MINUTES + 1) * 60_000)), 1);
});
