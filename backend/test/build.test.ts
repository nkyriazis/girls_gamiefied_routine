import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'fs';
import path from 'path';
import { tempDir } from './helpers';

// Every STATE names the build the server runs (#147): the image's BUILD_ID (the release's commit), so a page
// loaded from another build reloads itself instead of rendering a STATE it may not fit ('dev' when unset:
// the dev stack and local images, which never reload).
const dir = tempDir();
writeFileSync(path.join(dir, 'data.json'), JSON.stringify({
  schemaVersion: 3, users: [], tasks: [], routines: [], routineTasks: [], kidRoutines: [], flows: [], schedules: [], rewards: [],
  settings: { timezone: 'Europe/Athens' }
}));
writeFileSync(path.join(dir, 'exercises.json'), JSON.stringify({ exercises: [] }));
process.env.DATA_FILE = path.join(dir, 'data.json');
process.env.EXERCISES_FILE = path.join(dir, 'exercises.json');
process.env.DB_FILE = path.join(dir, 'routine.db');
process.env.BUILD_ID = '0123456789abcdef0123456789abcdef01234567';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { reloadConfig } = require('../src/config') as typeof import('../src/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const db = require('../src/db') as typeof import('../src/db');
if (reloadConfig()?.type !== 'updated') throw new Error('test config rejected');

test('STATE carries the BUILD_ID the server was started with', async () => {
  assert.equal((await db.appState()).build, '0123456789abcdef0123456789abcdef01234567');
});

test("BUILD_ID unset or empty is 'dev'", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { buildId } = require('../src/paths') as typeof import('../src/paths');
  assert.equal(buildId({}), 'dev');
  assert.equal(buildId({ BUILD_ID: '' }), 'dev');
  assert.equal(buildId({ BUILD_ID: 'abc' }), 'abc');
});
