// The runtime state's older shapes, outside the database (#146). The database moves itself forward
// (MIGRATIONS in store.ts), and so does data.json (configMigrations.ts); what is left is the state as text: a
// snapshot saved from Προχωρημένα (GET /api/admin/state) and put back later, or the legacy state.json and
// logs.jsonl the first start imports (migrate.ts). Each is brought forward here before the state schema, which
// knows today's names only, so an old one loads as it did. Pure functions; the input is never changed.

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Rename a key, keeping the others' order. */
const renameKey = (o: Record<string, unknown>, from: string, to: string, value: (v: unknown) => unknown = v => v) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => (k === from ? [to, value(v)] : [k, v])));

/**
 * A state snapshot in today's shape. #146: a chore and an achievement are both deeds, so `choreInstances` is
 * `deedInstances` and each one's `choreId` its `deedId` (store.ts's migration does the same to the table).
 * Anything else, a snapshot already new included, comes back as it was, for the schema to judge.
 */
export function migrateSnapshot(value: unknown): unknown {
  if (!isObject(value) || !('choreInstances' in value) || 'deedInstances' in value) return value;
  return renameKey(value, 'choreInstances', 'deedInstances', list => (Array.isArray(list)
    ? list.map(i => (isObject(i) ? renameKey(i, 'choreId', 'deedId') : i))
    : list));
}

/** An action log entry in today's names: CHORE_* is DEED_*, and its details' `choreId` is `deedId` (as store.ts's migration). */
export function migrateLogEntry<T extends { type: string; details: unknown }>(entry: T): T {
  if (!entry.type.startsWith('CHORE_')) return entry;
  const details = isObject(entry.details) && 'choreId' in entry.details ? renameKey(entry.details, 'choreId', 'deedId') : entry.details;
  return { ...entry, type: `DEED_${entry.type.slice('CHORE_'.length)}`, details };
}
