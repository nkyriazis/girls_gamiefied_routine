import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, rmdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import path from 'path';
import Ajv from 'ajv';
import { ConfigFile } from '../src/config';
import { DataMigration, migrateData } from '../src/configMigrations';
import { tempDir } from './helpers';

// The machinery of config migrations (#146), on a made-up format: version 1 is { items: [{ cat: 'x' | 'y' }] }
// with no version, version 2 renames the key and a value ({ schemaVersion: 2, items: [{ kind: 'a' | 'b' }] }).
// The real steps of data.json are tested with its own files in dataMigrations.test.ts.

type Doc = { schemaVersion: 2; items: { kind: string }[] };
const STEPS: DataMigration[] = [
  data => ({ ...data, items: (data.items as { cat: string }[]).map(({ cat, ...rest }) => ({ ...rest, kind: cat === 'x' ? 'b' : 'a' })) }),
];
const schema = {
  type: 'object', required: ['schemaVersion', 'items'], additionalProperties: false,
  properties: {
    schemaVersion: { const: 2 },
    items: { type: 'array', items: { type: 'object', required: ['kind'], additionalProperties: false, properties: { kind: { enum: ['a', 'b'] } } } },
  },
};
const validate = new Ajv().compile(schema);
const EMPTY: Doc = { schemaVersion: 2, items: [] };
const OLD = { items: [{ cat: 'x' }, { cat: 'y' }] };
const NEW: Doc = { schemaVersion: 2, items: [{ kind: 'b' }, { kind: 'a' }] };
const OLD_TEXT = JSON.stringify(OLD, null, 4) + '\n'; // not the server's own formatting: kept byte for byte

function setup(text = OLD_TEXT) {
  const dir = tempDir();
  const file = path.join(dir, 'doc.json');
  writeFileSync(file, text, { mode: 0o640 });
  const cfg = new ConfigFile<Doc>(file, { schema, validate }, EMPTY, () => [], value => migrateData(value, STEPS));
  const kept = () => readdirSync(dir).filter(f => f.startsWith('doc.json.pre-v'));
  return { dir, file, cfg, kept };
}

test('migrateData: no version is version 1; each step runs once, in order, and the version goes first', () => {
  const steps: DataMigration[] = [d => ({ ...d, a: 1 }), d => ({ ...d, b: (d.a as number) + 1 })];
  const from1 = migrateData({ z: 0 }, steps);
  assert.deepEqual(from1, { value: { schemaVersion: 3, z: 0, a: 1, b: 2 }, from: 1, to: 3 });
  assert.deepEqual(Object.keys(from1.value as object), ['schemaVersion', 'z', 'a', 'b']);
  assert.deepEqual(migrateData({ schemaVersion: 2, z: 0, a: 5 }, steps).value, { schemaVersion: 3, z: 0, a: 5, b: 6 });
  // Current, newer, not whole, not an object: handed back as is, for the schema to say
  for (const value of [{ schemaVersion: 3 }, { schemaVersion: 4 }, { schemaVersion: 1.5 }, { schemaVersion: '2' }, [], null, 'x']) {
    const m = migrateData(value, steps);
    assert.equal(m.value, value);
    assert.equal(m.from, m.to);
  }
  const input = { z: 0 };
  migrateData(input, steps);
  assert.deepEqual(input, { z: 0 }, 'the input is never changed');
});

test('an old file loads migrated, is written forward once, and its old text is kept beside byte for byte', () => {
  const { file, cfg, kept } = setup();
  const before = statSync(file);
  assert.equal(cfg.reload(), 'updated');
  assert.deepEqual(cfg.get(), NEW);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf-8')), NEW, 'the file on disk is the new format');
  assert.deepEqual(cfg.migrated && { ...cfg.migrated, keptAs: undefined }, { from: 1, to: 2, keptAs: undefined });
  assert.equal(kept().length, 1);
  assert.equal(cfg.migrated?.keptAs, kept()[0]);
  assert.match(kept()[0], /^doc\.json\.pre-v2-\d{4}-\d\d-\d\d_\d{6}$/);
  assert.equal(readFileSync(path.join(path.dirname(file), kept()[0]), 'utf-8'), OLD_TEXT);
  for (const f of [file, path.join(path.dirname(file), kept()[0])]) {
    const s = statSync(f);
    assert.deepEqual([s.mode & 0o777, s.uid, s.gid], [before.mode & 0o777, before.uid, before.gid], `${path.basename(f)} keeps the owner and mode`);
  }
  const version = cfg.version();
  // The watcher's next poll finds the text the migration wrote: nothing moves, nothing more is kept
  assert.equal(cfg.reload(), 'unchanged');
  assert.equal(cfg.migrated, null);
  assert.equal(cfg.version(), version);
  assert.equal(kept().length, 1);
});

test('the same old file put back again (a backup restored) migrates again, kept beside under another name', () => {
  const { file, cfg, kept } = setup();
  cfg.reload();
  writeFileSync(file, OLD_TEXT);
  assert.equal(cfg.reload(), 'updated');
  assert.equal(cfg.migrated?.from, 1);
  assert.equal(kept().length, 2, 'never over the first one, even in the same second');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf-8')), NEW);
});

test('an old file the schema still refuses after migrating is not rewritten, and nothing is kept', () => {
  const bad = JSON.stringify({ items: [{ cat: 'x', extra: true }] });
  const { file, cfg, kept } = setup(bad);
  assert.equal(cfg.reload(), 'invalid');
  assert.deepEqual(cfg.get(), EMPTY);
  assert.equal(readFileSync(file, 'utf-8'), bad);
  assert.deepEqual(kept(), []);
  assert.equal(cfg.migrated, null);
});

test('a file from a newer release is refused as it is (the schema knows only this version)', () => {
  const newer = JSON.stringify({ schemaVersion: 3, items: [] });
  const { file, cfg, kept } = setup(newer);
  assert.equal(cfg.reload(), 'invalid');
  assert.equal(readFileSync(file, 'utf-8'), newer);
  assert.deepEqual(kept(), []);
});

test('when the file cannot be written forward, the migrated config is live anyway and the file stays as it was', () => {
  const { file, cfg } = setup();
  mkdirSync(`${file}.tmp`); // the atomic write's temp path is taken: the write fails
  assert.equal(cfg.reload(), 'updated');
  assert.deepEqual(cfg.get(), NEW, 'the migrated value, never the empty fallback');
  assert.equal(cfg.problem(), null);
  assert.ok(cfg.migrated?.error, 'the reload says why');
  assert.ok(cfg.migrated?.keptAs, 'the old text was kept before the write was tried');
  assert.equal(readFileSync(file, 'utf-8'), OLD_TEXT);
  // The next poll finds the same old text: no second attempt, no second report
  assert.equal(cfg.reload(), 'unchanged');
  assert.equal(cfg.migrated, null);
  // Once the disk takes writes again, a save writes the new format, under the version of the text on disk
  rmdirSync(`${file}.tmp`);
  assert.equal(cfg.save(NEW, { version: cfg.version() }), null);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf-8')), NEW);
});

test('validate and save take an old text forward: saved in the new format', () => {
  const { file, cfg } = setup(JSON.stringify(NEW));
  cfg.reload();
  assert.deepEqual(cfg.validate({ items: [{ cat: 'y' }] }, 'x'), { error: null, warnings: [] });
  assert.equal(cfg.save({ items: [{ cat: 'y' }] }, { version: cfg.version() }), null);
  assert.deepEqual(cfg.get(), { schemaVersion: 2, items: [{ kind: 'a' }] });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf-8')), { schemaVersion: 2, items: [{ kind: 'a' }] });
  assert.ok(cfg.validate({ items: [{ cat: 'y', extra: 1 }] }, 'x').error, 'still refused when it is wrong once migrated');
});

test('an old empty config is the empty config: the guard sees it migrated', () => {
  const { cfg } = setup(JSON.stringify(NEW));
  cfg.reload();
  const refusal = cfg.save({ items: [] });
  assert.match(refusal?.message ?? '', /empty config/);
  assert.deepEqual(cfg.get(), NEW);
});
