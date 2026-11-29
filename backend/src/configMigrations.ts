// data.json's format version (#146). A file names its shape with `schemaVersion`; one without it is version 1
// (every file written before the version existed). DATA_MIGRATIONS[n - 1] takes a version n file to n + 1: a
// pure function of the parsed JSON, which must not fail on any file the schema of version n accepted.
// ConfigFile runs them on every text it reads or is given (config.ts), so the family's file on disk, an old
// backup put back, and an old text pasted in Προχωρημένα or POSTed to /api/admin/data all come forward the same
// way, and only then meet the schema, which knows the current version only. A released step is never edited: a
// later change of shape is a new step at the end, with the schema, shared/types.ts and the example moved to it.
//
// No imports: test-schemas.js reads it too.

/** One step: a version n file (its `schemaVersion` already dropped) to version n + 1's shape. */
export type DataMigration = (data: Record<string, unknown>) => Record<string, unknown>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Rename a key in place, keeping the others' order (a diff of the file then shows only what changed). */
const renameKey = (o: Record<string, unknown>, from: string, to: string, value: (v: unknown) => unknown) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => (k === from ? [to, value(v)] : [k, v])));

export const DATA_MIGRATIONS: DataMigration[] = [
  // v1 → v2 (#146, GLOSSARY.md: Deed, Achievement): the list `chores` is `deeds` (a chore and an achievement are
  // both deeds), an item's `category` is its `kind`, and 'bonus' is 'achievement'. The ids stay: the database's
  // deed instances and the action log name them.
  data => ('chores' in data
    ? renameKey(data, 'chores', 'deeds', list => (Array.isArray(list)
      ? list.map(c => (isObject(c) ? renameKey(c, 'category', 'kind', v => (v === 'bonus' ? 'achievement' : v)) : c))
      : list))
    : data),
];

/** The version every file is migrated to, and the only one the schema accepts. */
export const DATA_VERSION = DATA_MIGRATIONS.length + 1;

/** A value after migrateData: `from` and `to` differ when it moved forward. */
export interface Migrated {
  value: unknown;
  from: number;
  to: number;
}

/** The version a parsed file says it has: its `schemaVersion`, or 1 without one. */
export function dataVersionOf(value: unknown): number {
  return isObject(value) && 'schemaVersion' in value ? (value.schemaVersion as number) : 1;
}

/**
 * The file in the current version's shape, `schemaVersion` first. A value that isn't an object, or names a
 * version that isn't a whole number from 1 up to the current one (a newer release's file, a typo), is
 * handed back as it is, for the schema to refuse. The input is never changed.
 */
export function migrateData(value: unknown, steps: DataMigration[] = DATA_MIGRATIONS): Migrated {
  const to = steps.length + 1;
  const from = dataVersionOf(value);
  if (!isObject(value) || !Number.isInteger(from) || from < 1 || from >= to) return { value, from, to: from };
  let data: Record<string, unknown> = structuredClone(value);
  for (let v = from; v < to; v++) data = { schemaVersion: v + 1, ...withoutVersion(steps[v - 1](withoutVersion(data))) };
  return { value: data, from, to };
}

function withoutVersion(data: Record<string, unknown>): Record<string, unknown> {
  const { schemaVersion: _, ...rest } = data;
  return rest;
}
