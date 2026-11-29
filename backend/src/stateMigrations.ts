// The runtime state's older shapes, outside the database (#146). The database moves itself forward
// (MIGRATIONS in store.ts), and so does data.json (configMigrations.ts); what is left is the state as text: a
// snapshot saved from Προχωρημένα (GET /api/admin/state) and put back later, or the legacy state.json and
// logs.jsonl the first start imports (migrate.ts). Each is brought forward here before the state schema, which
// knows today's names only, so an old one loads as it did. Pure functions; the input is never changed.

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Rename a key, keeping the others' order. */
const renameKey = (o: Record<string, unknown>, from: string, to: string, value: (v: unknown) => unknown = v => v) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => (k === from ? [to, value(v)] : [k, v])));

/** Each item of a list, renamed in place by `rename` (anything that isn't a list of objects is left alone). */
const eachItem = (rename: (item: Record<string, unknown>) => Record<string, unknown>) => (list: unknown) =>
  (Array.isArray(list) ? list.map(i => (isObject(i) ? rename(i) : i)) : list);

// The snapshot's renames, oldest first, each the work of one slice of #146 and each on its own: it applies when
// the old key is there and the new one isn't, so a snapshot from before any of them, or from between two,
// loads alike. A new rename is appended here (and to store.ts's MIGRATIONS for the table).
const SNAPSHOT_RENAMES: { from: string; to: string; item?: (item: Record<string, unknown>) => Record<string, unknown> }[] = [
  // A chore and an achievement are both deeds: each one's `choreId` is its `deedId`
  { from: 'choreInstances', to: 'deedInstances', item: i => renameKey(i, 'choreId', 'deedId') },
  // The store's records by the glossary's names (Purchase, Gift)
  { from: 'spendings', to: 'purchases' },
  { from: 'starTransfers', to: 'gifts' },
  // A routine run by its glossary name (Routine run): a run is a routineRun, a task done in it a routineRunTask,
  // which names its run `runId`
  { from: 'routineExecutions', to: 'routineRuns' },
  { from: 'taskExecutions', to: 'routineRunTasks', item: i => renameKey(i, 'executionId', 'runId') },
  // The group game by its glossary name (Group game)
  { from: 'exerciseSessions', to: 'groupGames' },
];

/**
 * A state snapshot in today's shape (SNAPSHOT_RENAMES; store.ts's migrations do the same to the tables).
 * Anything else, a snapshot already new included, comes back as it was, for the schema to judge.
 */
export function migrateSnapshot(value: unknown): unknown {
  if (!isObject(value)) return value;
  return SNAPSHOT_RENAMES.reduce<Record<string, unknown>>((o, r) => (r.from in o && !(r.to in o)
    ? renameKey(o, r.from, r.to, r.item ? eachItem(r.item) : undefined)
    : o), value);
}

// The action log's old names (store.ts's migrations rename the stored ones the same way): a type, or a prefix
// of types, what it is called now (unchanged when `to` is absent), and the details' fields it carries under
// old names, [old, new] each, renamed where the entry has them
const LOG_RENAMES: { type: string | RegExp; to?: (type: string) => string; fields?: [string, string][] }[] = [
  { type: /^CHORE_/, to: t => `DEED_${t.slice('CHORE_'.length)}`, fields: [['choreId', 'deedId']] },
  { type: 'SPEND_STARS', to: () => 'PURCHASE_MADE' },
  { type: /^SPENDING_/, to: t => `PURCHASE_${t.slice('SPENDING_'.length)}`, fields: [['spendingId', 'purchaseId']] },
  { type: 'TRANSFER_REQUEST', to: () => 'GIFT_MADE', fields: [['transferId', 'giftId']] },
  { type: /^TRANSFER_/, to: t => `GIFT_${t.slice('TRANSFER_'.length)}`, fields: [['transferId', 'giftId']] },
  // A routine run is a run (Routine run), not an execution; a kid's routine is not an assignment (Kid's routine)
  { type: 'TASK_COMPLETE', fields: [['executionId', 'runId']] },
  { type: 'TRIGGER_ROUTINE_SKIPPED', fields: [['existingExecutionId', 'runId']] },
  { type: 'FLOW_ROUTINE_SKIPPED', fields: [['executionId', 'runId'], ['assignmentId', 'kidRoutineId']] },
  // The group game (Group game), not an exercise session: its id is `gameId`
  { type: /^EXERCISE_SESSION_/, to: t => `GROUP_GAME_${t.slice('EXERCISE_SESSION_'.length)}`, fields: [['sessionId', 'gameId']] },
];

/**
 * An action log entry in today's names (LOG_RENAMES): CHORE_* is DEED_*, SPENDING_* PURCHASE_*, TRANSFER_* GIFT_*,
 * EXERCISE_SESSION_* GROUP_GAME_* (with `gameId`), a routine run's id is `runId` and a kid's routine's `kidRoutineId`.
 */
export function migrateLogEntry<T extends { type: string; details: unknown }>(entry: T): T {
  const r = LOG_RENAMES.find(l => (typeof l.type === 'string' ? l.type === entry.type : l.type.test(entry.type)));
  if (!r) return entry;
  const details = (r.fields ?? []).reduce<unknown>((d, [from, to]) =>
    (isObject(d) && from in d && !(to in d) ? renameKey(d, from, to) : d), entry.details);
  return { ...entry, type: r.to ? r.to(entry.type) : entry.type, details };
}
