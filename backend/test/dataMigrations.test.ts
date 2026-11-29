import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'child_process';
import { readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { DATA_SCHEMA_VERSION } from '../../shared/types';
import { tempDir } from './helpers';

// data.json's own migrations (#146), on a family's file: the example as it shipped before the format version
// (fixtures/data.v1.example.json, master's backend/data.example.json before #146) stands in for piserve's file.
// v1 → v2: the list `chores` is `deeds`, an item's `category` is its `kind`, and 'bonus' is 'achievement'
// (GLOSSARY.md: Deed, Achievement).
const V1_TEXT = readFileSync(path.join(__dirname, 'fixtures/data.v1.example.json'), 'utf-8');
const V1 = JSON.parse(V1_TEXT);
const dir = tempDir();
const DATA = path.join(dir, 'data.json');
writeFileSync(DATA, V1_TEXT);
writeFileSync(path.join(dir, 'exercises.json'), readFileSync(path.join(__dirname, '../exercises.example.json')));
process.env.DATA_FILE = DATA;
process.env.EXERCISES_FILE = path.join(dir, 'exercises.json');
process.env.DB_FILE = path.join(dir, 'routine.db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { reloadConfig, dataConfig } = require('../src/config') as typeof import('../src/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DATA_VERSION, migrateData } = require('../src/configMigrations') as typeof import('../src/configMigrations');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { check, dataSchema } = require('../src/schemas') as typeof import('../src/schemas');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const db = require('../src/db') as typeof import('../src/db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { server } = require('../src/server') as typeof import('../src/server');
before(() => server.ready());

let mark = 0;
/** The CONFIG_* entries logged since the last call, oldest first. */
function logged() {
  const entries = db.readLastLogs(200).filter(l => /^CONFIG_/.test(l.type)).reverse();
  const fresh = entries.slice(mark);
  mark = entries.length;
  return fresh.map(l => ({ type: l.type, ...(l.details as object) }));
}
const kept = () => readdirSync(dir).filter(f => f.startsWith('data.json.pre-v'));
type Item = Record<string, unknown>;

test('the version is the same number in the migrations, the types, the schema and the example', () => {
  assert.equal(DATA_VERSION, 2);
  assert.equal(DATA_SCHEMA_VERSION, DATA_VERSION);
  const schema = dataSchema.schema as { required: string[]; properties: { schemaVersion: { const: number } } };
  assert.equal(schema.properties.schemaVersion.const, DATA_VERSION);
  assert.ok(schema.required.includes('schemaVersion'), 'required: a file without it is version 1');
  const example = JSON.parse(readFileSync(path.join(__dirname, '../data.example.json'), 'utf-8'));
  assert.equal(example.schemaVersion, DATA_VERSION, 'a new install starts in the current format');
  assert.equal(check(dataSchema, example, 'x'), null);
  assert.ok(!('chores' in example), 'the list is deeds');
  assert.deepEqual(example.deeds.filter((c: Item) => c.kind === 'achievement').map((c: Item) => c.id),
    ['achievement-school-food', 'achievement-homework-early', 'achievement-good-behavior', 'achievement-helped-friend']);
});

test('v1 → v2, record by record: chores is deeds, each one\'s category is its kind, bonus is achievement, everything else as it was', () => {
  const { value, from, to } = migrateData(V1);
  const v2 = value as Record<string, unknown> & { deeds: Item[] };
  assert.deepEqual([from, to], [1, 2]);
  assert.equal(check(dataSchema, v2, 'x'), null);
  assert.deepEqual(Object.keys(v2), ['schemaVersion', ...Object.keys(V1).map(k => (k === 'chores' ? 'deeds' : k))], 'deeds where chores was');
  for (const key of Object.keys(V1).filter(k => k !== 'chores')) {
    assert.equal(JSON.stringify(v2[key]), JSON.stringify(V1[key]), `${key} unchanged, byte for byte`);
  }
  assert.equal(v2.deeds.length, V1.chores.length);
  V1.chores.forEach((old: Item, i: number) => {
    const now = v2.deeds[i];
    assert.deepEqual(Object.keys(now), Object.keys(old).map(k => (k === 'category' ? 'kind' : k)), `${old.id}: same keys, same order`);
    for (const k of Object.keys(old).filter(k => k !== 'category')) assert.deepEqual(now[k], old[k], `${old.id}.${k}`);
    assert.equal(now.kind, old.category === 'bonus' ? 'achievement' : old.category);
    assert.equal(now.id, old.id, 'the ids stay: the database and the log name them');
  });
  assert.deepEqual(v2.deeds.map(c => c.kind), ['chore', 'chore', 'chore', 'chore', 'chore', 'achievement', 'achievement', 'achievement', 'achievement']);
});

test('an item with no category gets no kind (a chore, as before); an unknown value is left for the schema to refuse', () => {
  const plain = { id: 'x', title: 'X', icon: { type: 'emoji', value: 'x' }, defaultStars: 1, availabilityCron: '0 8 * * *', expirationHours: 1 };
  const v2 = migrateData({ ...V1, chores: [plain, { ...plain, id: 'y', category: 'other' }] }).value as { deeds: Item[] };
  assert.deepEqual(v2.deeds[0], plain);
  assert.equal(v2.deeds[1].kind, 'other');
  assert.ok(check(dataSchema, v2, 'x'));
  const { chores: _, ...none } = V1;
  const v2none = migrateData(none).value as Record<string, unknown>;
  assert.ok(!('chores' in v2none) && !('deeds' in v2none), 'no list, none added');
  assert.equal(check(dataSchema, v2none, 'x'), null, 'the list is optional');
});

test('the family\'s v1 file at startup: migrated, written forward, kept beside, one CONFIG_MIGRATED', () => {
  const change = reloadConfig();
  db.logConfigReload(change, { startup: true });
  assert.equal(change?.type, 'updated');
  assert.equal(dataConfig.problem(), null);
  assert.equal(dataConfig.get().schemaVersion, 2);
  assert.deepEqual(JSON.parse(readFileSync(DATA, 'utf-8')), migrateData(V1).value);
  assert.equal(kept().length, 1);
  assert.equal(readFileSync(path.join(dir, kept()[0]), 'utf-8'), V1_TEXT, 'the old file, byte for byte');
  assert.deepEqual(logged(), [{ type: 'CONFIG_MIGRATED', file: 'data.json', from: 1, to: 2, keptAs: kept()[0] }]);
  // The watcher's next poll finds the text the migration wrote: nothing to log
  db.logConfigReload(reloadConfig());
  assert.deepEqual(logged(), []);
});

test('an old backup put back (restore-backup.sh) migrates on the next poll, in one log line', () => {
  writeFileSync(DATA, V1_TEXT.replace('"Ηλέκτρα"', '"Ηλέκτρα Β."'));
  db.logConfigReload(reloadConfig());
  const lines = logged();
  assert.equal(lines.length, 1);
  assert.deepEqual({ ...lines[0], keptAs: undefined }, { type: 'CONFIG_MIGRATED', file: 'data.json', from: 1, to: 2, keptAs: undefined, changed: ['users'] });
  assert.equal(kept().length, 2);
  assert.equal(dataConfig.get().users[0].name, 'Ηλέκτρα Β.');
  db.logConfigReload(reloadConfig());
  assert.deepEqual(logged(), []);
});

test('an old text pasted in Προχωρημένα is saved migrated, and the answer carries what was saved', async () => {
  const version = dataConfig.version();
  const old = { ...V1, rewards: V1.rewards.slice(1) };
  const res = await server.inject({
    method: 'POST', url: `/api/admin/data?version=${version}&source=advanced&replace=1`,
    payload: JSON.stringify(old), headers: { 'content-type': 'application/json' },
  });
  assert.equal(res.statusCode, 200, res.body);
  const body = res.json();
  assert.deepEqual(body.migrated, { from: 1, to: 2 });
  assert.deepEqual(body.data, migrateData(old).value, 'the editor shows the file as it is now');
  assert.equal(body.version, dataConfig.version());
  assert.deepEqual(JSON.parse(readFileSync(DATA, 'utf-8')), migrateData(old).value);
  // A current text is answered as before: no migrated, no data
  const again = await server.inject({
    method: 'POST', url: `/api/admin/data?version=${body.version}&source=advanced`,
    payload: JSON.stringify(body.data), headers: { 'content-type': 'application/json' },
  });
  assert.deepEqual(Object.keys(again.json()).sort(), ['success', 'version']);
});

test('the Advanced editor\'s check takes an old text too', async () => {
  const res = await server.inject({ method: 'POST', url: '/api/admin/validate', payload: V1_TEXT, headers: { 'content-type': 'application/json' } });
  assert.equal(res.json().valid, true);
});

test('npm run test-schemas reads data.json through the migrations (it finds the module where it runs)', () => {
  // Its exit code also covers this machine's own data.json, if there is one: only the example's line is asserted
  const { stdout } = spawnSync(process.execPath, [path.join(__dirname, '../test-schemas.js')], { encoding: 'utf-8' });
  assert.match(stdout, /data\.example\.json is VALID \(format v2\)/);
});
