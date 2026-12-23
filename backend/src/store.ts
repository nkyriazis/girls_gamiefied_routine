import { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
  ActionLog, DeedInstance, Device, ExerciseAssignment, GroupGame, FlowRun, HelpSeen, RoutineRun, RoutineRunPlace,
  RoutineRunTask, Gift, Purchase, StateSnapshot
} from '../../shared/types';
import type { LessonRun } from '../../shared/lessons';
import type { ExamSheet } from '../../shared/exam';
import { kidRoutineSteps } from './configMigrations';

// ============================================================================
// SQLite persistence for runtime state and history.
//
// Every mutation is written through immediately (no in-memory copy, no
// debounce), so a crash or restart can't lose acknowledged changes. The
// backend is single-process and node:sqlite is synchronous, so each exported
// operation is atomic with respect to other requests. Every write to runtime
// state calls `onChange` (the action log doesn't count), which is how clients
// hear about it (sync.ts).
// ============================================================================

// Schema migrations, applied in order and tracked with PRAGMA user_version.
// Never edit a released entry — append a new one. An entry is SQL, or a function for a change SQL can't say
// plainly (JSON rewritten in place), run in the same transaction.
/** A flow run as stored: what clients get (FlowRun, whose `userIds` is computed) plus who already dismissed its alarm and whom it is for (the kids its flow named when it began; absent: everyone). */
export type StoredFlowRun = Omit<FlowRun, 'userIds'> & { dismissedBy?: string[]; alarmFor?: string[] };

const MIGRATIONS: (string | ((db: DatabaseSync) => void))[] = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE user_stars (userId TEXT PRIMARY KEY, stars INTEGER NOT NULL);
  CREATE TABLE routine_executions (
    id TEXT PRIMARY KEY, userId TEXT NOT NULL, routineId TEXT NOT NULL,
    startedAt TEXT NOT NULL, totalStars INTEGER NOT NULL, completedAt TEXT
  );
  CREATE INDEX routine_executions_user ON routine_executions (userId);
  CREATE TABLE task_executions (
    id TEXT PRIMARY KEY, executionId TEXT NOT NULL, taskId TEXT NOT NULL,
    duration INTEGER NOT NULL, isOnTime INTEGER NOT NULL, completedAt TEXT NOT NULL
  );
  CREATE INDEX task_executions_execution ON task_executions (executionId);
  CREATE TABLE spendings (
    id TEXT PRIMARY KEY, userId TEXT NOT NULL, rewardId TEXT NOT NULL,
    cost INTEGER NOT NULL, createdAt TEXT NOT NULL, status TEXT NOT NULL
  );
  CREATE TABLE star_transfers (
    id TEXT PRIMARY KEY, fromUserId TEXT NOT NULL, toUserId TEXT NOT NULL,
    amount INTEGER NOT NULL, createdAt TEXT NOT NULL, status TEXT NOT NULL, resolvedAt TEXT
  );
  CREATE TABLE chore_instances (
    id TEXT PRIMARY KEY, choreId TEXT NOT NULL, status TEXT NOT NULL,
    availableAt TEXT NOT NULL, expiresAt TEXT NOT NULL,
    claimedBy TEXT, claimedAt TEXT, attemptedAt TEXT, confirmedAt TEXT, rejectedAt TEXT,
    starsAwarded INTEGER
  );
  CREATE INDEX chore_instances_status ON chore_instances (status);
  CREATE TABLE exercise_sessions (
    id TEXT PRIMARY KEY, playerIds TEXT NOT NULL, categories TEXT NOT NULL,
    totalRounds INTEGER NOT NULL, currentRound INTEGER NOT NULL,
    questionsPerRound INTEGER NOT NULL, currentQuestionIndex INTEGER NOT NULL,
    exerciseIds TEXT NOT NULL, answers TEXT NOT NULL, startedAt TEXT NOT NULL,
    completedAt TEXT, totalStarsEarned TEXT NOT NULL
  );
  CREATE TABLE exercise_assignments (
    id TEXT PRIMARY KEY, userId TEXT NOT NULL, exerciseId TEXT NOT NULL,
    date TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL,
    assignedAt TEXT NOT NULL, completedAt TEXT, starsAwarded INTEGER
  );
  CREATE INDEX exercise_assignments_date ON exercise_assignments (date, userId);
  CREATE TABLE action_logs (
    id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, type TEXT NOT NULL, details TEXT NOT NULL
  );
  CREATE INDEX action_logs_timestamp ON action_logs (timestamp);
  `,
  // What is on screen right now: running flows and routines (see FlowRun/RoutineRun)
  `
  CREATE TABLE flow_runs (
    id TEXT PRIMARY KEY, flowId TEXT NOT NULL, steps TEXT NOT NULL, stepIndex INTEGER NOT NULL,
    parentRunId TEXT, startedAt TEXT NOT NULL
  );
  CREATE TABLE routine_runs (
    id TEXT PRIMARY KEY, userId TEXT NOT NULL UNIQUE, routineId TEXT NOT NULL, taskIndex INTEGER NOT NULL,
    taskStartedAt TEXT NOT NULL, finishedAt TEXT, flowRunId TEXT
  );
  `,
  // Problems are answered step by step: where the kid is, and the wrong tries per step
  `
  ALTER TABLE exercise_assignments ADD COLUMN stepIndex INTEGER;
  ALTER TABLE exercise_assignments ADD COLUMN mistakes TEXT;
  `,
  // Extra problems a kid asks for, on top of the daily set
  `
  ALTER TABLE exercise_assignments ADD COLUMN extra INTEGER;
  `,
  // Help tours already played on the kids' screens
  `
  CREATE TABLE help_seen (id TEXT PRIMARY KEY, seenAt TEXT NOT NULL);
  `,
  // When a flow run entered its current step (an alarm rings only for so long)
  `
  ALTER TABLE flow_runs ADD COLUMN stepStartedAt TEXT;
  `,
  // A finished group game closed with «Επιστροφή»: kept, but no longer on the screens
  `
  ALTER TABLE exercise_sessions ADD COLUMN dismissedAt TEXT;
  `,
  // When a parent gave or revoked a purchase (STATE keeps the recently decided ones, #34)
  `
  ALTER TABLE spendings ADD COLUMN resolvedAt TEXT;
  `,
  // The steps of an exercise shown worked («Δείξε μου», Αυστηρό after its tries), for Ιστορικό (#68).
  // NULL, as in every row from before, reads as none.
  `
  ALTER TABLE exercise_assignments ADD COLUMN shown TEXT;
  `,
  // A retry of an item shown worked (#136): the assignment it retries. NULL, as in every row from before,
  // reads as not a retry.
  `
  ALTER TABLE exercise_assignments ADD COLUMN retryOf TEXT;
  `,
  // A kid's place in each long-text lesson of the library (shared/lessons.ts): one row per kid and lesson
  `
  CREATE TABLE lesson_runs (
    id TEXT PRIMARY KEY, userId TEXT NOT NULL, lessonId TEXT NOT NULL, stop INTEGER NOT NULL, mistakes TEXT NOT NULL,
    paid TEXT NOT NULL, choices TEXT, startedAt TEXT NOT NULL, updatedAt TEXT NOT NULL, completedAt TEXT, round INTEGER NOT NULL
  );
  `,
  // A chore and an achievement are both deeds (#146, GLOSSARY.md: Deed); `chore` names the household kind only.
  // The table and its column take the umbrella's name (a rename keeps every row and its rowid), and so do
  // the action log's entries about them, which name the deed in `choreId`.
  `
  ALTER TABLE chore_instances RENAME TO deed_instances;
  ALTER TABLE deed_instances RENAME COLUMN choreId TO deedId;
  DROP INDEX chore_instances_status;
  CREATE INDEX deed_instances_status ON deed_instances (status);
  UPDATE action_logs SET type = 'DEED_' || substr(type, 7) WHERE substr(type, 1, 6) = 'CHORE_';
  UPDATE action_logs SET details = replace(details, '"choreId":', '"deedId":')
    WHERE substr(type, 1, 5) = 'DEED_' AND instr(details, '"choreId":') > 0;
  `,
  // A purchase and a gift by their glossary names (#146, GLOSSARY.md: Purchase, Gift): the tables (a rename
  // keeps every row and its rowid, so an untouched snapshot hashes the same, #98), the action log's entries
  // and the ids in their details, and the gift form's played tour (its id names the gift now; its bubbles are
  // the same, so it isn't offered again).
  `
  ALTER TABLE spendings RENAME TO purchases;
  ALTER TABLE star_transfers RENAME TO gifts;
  UPDATE action_logs SET type = CASE type
      WHEN 'SPEND_STARS' THEN 'PURCHASE_MADE'
      WHEN 'TRANSFER_REQUEST' THEN 'GIFT_MADE'
      ELSE 'PURCHASE_' || substr(type, 10) END
    WHERE type = 'SPEND_STARS' OR type = 'TRANSFER_REQUEST' OR substr(type, 1, 9) = 'SPENDING_';
  UPDATE action_logs SET type = 'GIFT_' || substr(type, 10) WHERE substr(type, 1, 9) = 'TRANSFER_';
  UPDATE action_logs SET details = replace(details, '"spendingId":', '"purchaseId":')
    WHERE substr(type, 1, 9) = 'PURCHASE_' AND instr(details, '"spendingId":') > 0;
  UPDATE action_logs SET details = replace(details, '"transferId":', '"giftId":')
    WHERE substr(type, 1, 5) = 'GIFT_' AND instr(details, '"transferId":') > 0;
  UPDATE help_seen SET id = 'store-gift' || substr(id, 15)
    WHERE substr(id, 1, 14) = 'store-transfer' AND (length(id) = 14 OR substr(id, 15, 1) = '@')
      AND 'store-gift' || substr(id, 15) NOT IN (SELECT id FROM help_seen);
  `,
  // A routine run is one row from its start to its close (#146, GLOSSARY.md: Routine run). Before, one run was
  // two rows under one id: routine_executions (the history: the routine's id, the stars, completedAt) and, while
  // on screen, routine_runs (its routineId the kid's routine's, finishedAt the same moment as completedAt).
  // Now routine_runs holds every run, the routine's id in routineId and the kid's routine's in kidRoutineId
  // (known only for a run on screen at the migration: NULL on older ones); routine_run_places holds where a run
  // on screen is, its row deleted on close as before; and a run's tasks done are routine_run_tasks, runId for
  // executionId. Every run keeps its rowid order (the snapshot reads by rowid, #98). The action log names a run
  // `runId` where it said executionId (and an older TRIGGER_ROUTINE_SKIPPED existingExecutionId).
  `
  CREATE TABLE routine_runs_new (
    id TEXT PRIMARY KEY, userId TEXT NOT NULL, routineId TEXT NOT NULL, kidRoutineId TEXT,
    startedAt TEXT NOT NULL, totalStars INTEGER NOT NULL, completedAt TEXT
  );
  INSERT INTO routine_runs_new (rowid, id, userId, routineId, kidRoutineId, startedAt, totalStars, completedAt)
    SELECT e.rowid, e.id, e.userId, e.routineId, r.routineId, e.startedAt, e.totalStars, e.completedAt
    FROM routine_executions e LEFT JOIN routine_runs r ON r.id = e.id ORDER BY e.rowid;
  CREATE TABLE routine_run_places (
    id TEXT PRIMARY KEY, taskIndex INTEGER NOT NULL, taskStartedAt TEXT NOT NULL, flowRunId TEXT
  );
  INSERT INTO routine_run_places (id, taskIndex, taskStartedAt, flowRunId)
    SELECT r.id, r.taskIndex, r.taskStartedAt, r.flowRunId FROM routine_runs r
    WHERE r.id IN (SELECT id FROM routine_executions) ORDER BY r.rowid;
  DROP TABLE routine_runs;
  DROP TABLE routine_executions;
  ALTER TABLE routine_runs_new RENAME TO routine_runs;
  CREATE INDEX routine_runs_user ON routine_runs (userId);
  -- At most one routine on screen per kid (routine_runs.userId was UNIQUE while it held only those)
  CREATE TRIGGER routine_run_places_one_per_kid BEFORE INSERT ON routine_run_places
    WHEN EXISTS (SELECT 1 FROM routine_run_places p JOIN routine_runs r ON r.id = p.id
      WHERE p.id != NEW.id AND r.userId = (SELECT userId FROM routine_runs WHERE id = NEW.id))
    BEGIN SELECT RAISE(ABORT, 'a kid has one routine on screen'); END;
  ALTER TABLE task_executions RENAME TO routine_run_tasks;
  ALTER TABLE routine_run_tasks RENAME COLUMN executionId TO runId;
  DROP INDEX task_executions_execution;
  CREATE INDEX routine_run_tasks_run ON routine_run_tasks (runId);
  UPDATE action_logs SET details = replace(details, '"executionId":', '"runId":')
    WHERE type IN ('TASK_COMPLETE', 'FLOW_ROUTINE_SKIPPED') AND instr(details, '"executionId":') > 0;
  UPDATE action_logs SET details = replace(details, '"existingExecutionId":', '"runId":')
    WHERE type = 'TRIGGER_ROUTINE_SKIPPED' AND instr(details, '"existingExecutionId":') > 0 AND instr(details, '"runId":') = 0;
  `,
  // A kid's routine by its glossary name (#146, GLOSSARY.md: Kid's routine), as data.json v3 names it
  // (configMigrations.ts): the steps of a flow on screen (copied from data.json when it started) name a kid's
  // routine `kidRoutineId`, without a routine action's unread `userId`, so a flow waiting at its alarm through
  // the deploy starts her routine after it; the log's FLOW_ROUTINE_SKIPPED names it `kidRoutineId` where it
  // said assignmentId, and the CONFIG_* entries' `changed` list says kidRoutines where it said routineAssignments.
  db => {
    const update = db.prepare('UPDATE flow_runs SET steps = ? WHERE id = ?');
    for (const run of db.prepare('SELECT id, steps FROM flow_runs ORDER BY rowid').all() as { id: string; steps: string }[]) {
      const steps = kidRoutineSteps(JSON.parse(run.steps));
      const text = JSON.stringify(steps);
      if (text !== run.steps) update.run(text, run.id);
    }
    db.exec(`
      UPDATE action_logs SET details = replace(details, '"assignmentId":', '"kidRoutineId":')
        WHERE type = 'FLOW_ROUTINE_SKIPPED' AND instr(details, '"assignmentId":') > 0;
      UPDATE action_logs SET details = replace(details, '"routineAssignments"', '"kidRoutines"')
        WHERE substr(type, 1, 7) = 'CONFIG_' AND instr(details, '"routineAssignments"') > 0;
    `);
  },
  // The group game by its glossary name (#146, GLOSSARY.md: Group game): the table (a rename keeps every row and
  // its rowid, so an untouched snapshot hashes the same after it, #98), the log's EXERCISE_SESSION_* entries and
  // the game's id in them (`gameId` for sessionId), and STATE_REPLACED's `changed`, which lists the snapshot's
  // collections by name. No tour moves: those whose bubbles changed have new ids.
  `
  ALTER TABLE exercise_sessions RENAME TO group_games;
  UPDATE action_logs SET type = 'GROUP_GAME_' || substr(type, 18) WHERE substr(type, 1, 17) = 'EXERCISE_SESSION_';
  UPDATE action_logs SET details = replace(details, '"sessionId":', '"gameId":')
    WHERE substr(type, 1, 11) = 'GROUP_GAME_' AND instr(details, '"sessionId":') > 0;
  UPDATE action_logs SET details = replace(details, '"exerciseSessions"', '"groupGames"')
    WHERE type = 'STATE_REPLACED' AND instr(details, '"exerciseSessions"') > 0;
  `,
  // A lesson's words by the glossary's (#146, GLOSSARY.md: Script step, Path, Replay): a kid's place in a lesson is
  // where the script step she is at is, `at` (`stop` before; a column rename keeps every row and its rowid). The log
  // follows: LESSON_REPLAYED for LESSON_RESTARTED, LESSON_WRONG's `at` for `stop`, LESSON_FINISHED's `path` for
  // `profile`. `round` stays as it was (1 the first time through). lesson_runs is not in the snapshot (#98).
  `
  ALTER TABLE lesson_runs RENAME COLUMN stop TO at;
  UPDATE action_logs SET type = 'LESSON_REPLAYED' WHERE type = 'LESSON_RESTARTED';
  UPDATE action_logs SET details = replace(details, '"stop":', '"at":')
    WHERE type = 'LESSON_WRONG' AND instr(details, '"stop":') > 0;
  UPDATE action_logs SET details = replace(details, '"profile":', '"path":')
    WHERE type = 'LESSON_FINISHED' AND instr(details, '"profile":') > 0;
  `,
  // A lesson's exam (#155, shared/exam.ts): each exam sheet a kid took or is taking, its questions as drawn, her
  // answers, and once the last came in its verdicts. Not in the snapshot, like lesson_runs (#98).
  `
  CREATE TABLE exam_sheets (
    id TEXT PRIMARY KEY, userId TEXT NOT NULL, lessonId TEXT NOT NULL, questions TEXT NOT NULL, answers TEXT NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, checkedAt TEXT, results TEXT, starsAwarded INTEGER
  );
  CREATE INDEX exam_sheets_kid ON exam_sheets (userId, lessonId);
  `,
  // Devices and PINs (#181): which browsers are a kid's, a shared screen or a parent's, and the PINs (salted scrypt
  // hashes; the token's sha256, never the token). Additive, and not in the snapshot: replacing the state leaves both.
  `
  CREATE TABLE devices (
    id TEXT PRIMARY KEY, tokenHash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, userId TEXT, label TEXT NOT NULL,
    createdAt TEXT NOT NULL, lastSeenAt TEXT NOT NULL
  );
  CREATE TABLE pins (id TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL);
  `,
  // Each kid stops her own alarm (#181 part 2): the kids who already dismissed the alarm a run waits at (JSON list of
  // ids), and whom it was for when it began (`alarmFor`, a list; absent: everyone), so a kid who leaves the config
  // can't turn it into an alarm for everyone. Both cleared whenever the run enters a step. Additive; flow_runs is
  // not in the snapshot.
  `ALTER TABLE flow_runs ADD COLUMN dismissedBy TEXT; ALTER TABLE flow_runs ADD COLUMN alarmFor TEXT;`,
];

// A device as stored (#181): the public Device and the sha256 of its cookie's token. A PIN as stored: its salt and scrypt hash.
export type DeviceRow = Omit<Device, 'unlocked'> & { tokenHash: string };
export type PinRow = { id: string; salt: string; hash: string };

// How a record field maps to its column. Column names equal the field names.
type Codec = 'text' | 'int' | 'bool' | 'json';
type Columns<T> = { [K in keyof T]-?: Codec };

// A table of records keyed by `id`. NULL columns become absent optional fields,
// so a record reads back exactly as it was written.
export class Table<T extends { id: string }> {
  private readonly keys: string[];

  constructor(
    private readonly db: DatabaseSync,
    readonly name: string,
    private readonly onChange: () => void,
    private readonly columns: Columns<T>,
    private readonly orderBy = 'rowid'
  ) {
    this.keys = Object.keys(columns);
  }

  /** Records matching an optional SQL condition, in insertion order. */
  all(where = '1', ...params: SQLInputValue[]): T[] {
    return this.db
      .prepare(`SELECT * FROM ${this.name} WHERE ${where} ORDER BY ${this.orderBy}`)
      .all(...params)
      .map(row => this.decode(row));
  }

  get(id: string): T | undefined {
    const row = this.db.prepare(`SELECT * FROM ${this.name} WHERE id = ?`).get(id);
    return row ? this.decode(row) : undefined;
  }

  count(): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS n FROM ${this.name}`).get() as { n: number };
    return row.n;
  }

  /** Insert or fully replace a record. */
  put(item: T): void {
    const updates = this.keys.filter(k => k !== 'id').map(k => `${k} = excluded.${k}`).join(', ');
    this.write(`ON CONFLICT (id) DO UPDATE SET ${updates}`, item);
  }

  /** Insert a record unless one with the same id exists. Returns whether it was inserted. */
  insertNew(item: T): boolean {
    return this.write('ON CONFLICT (id) DO NOTHING', item) > 0;
  }

  /** Delete records matching an SQL condition. Returns how many were deleted. */
  deleteWhere(where: string, ...params: SQLInputValue[]): number {
    const changes = Number(this.db.prepare(`DELETE FROM ${this.name} WHERE ${where}`).run(...params).changes);
    if (changes > 0) this.onChange();
    return changes;
  }

  // Only an id conflict is handled; any other constraint violation throws.
  private write(onConflict: string, item: T): number {
    const placeholders = this.keys.map(() => '?').join(', ');
    const values = this.keys.map(key => this.encode(key, (item as Record<string, unknown>)[key]));
    const sql = `INSERT INTO ${this.name} (${this.keys.join(', ')}) VALUES (${placeholders}) ${onConflict}`;
    const changes = Number(this.db.prepare(sql).run(...values).changes);
    if (changes > 0) this.onChange();
    return changes;
  }

  private encode(key: string, value: unknown): SQLInputValue {
    const codec = this.columns[key as keyof T];
    if (value === undefined || (value === null && codec !== 'json')) return null;
    switch (codec) {
      case 'bool': return value ? 1 : 0;
      case 'json': return JSON.stringify(value);
      default: return value as SQLInputValue;
    }
  }

  private decode(row: Record<string, unknown>): T {
    const item: Record<string, unknown> = {};
    for (const key of this.keys) {
      const value = row[key];
      if (value === null || value === undefined) continue;
      switch (this.columns[key as keyof T]) {
        case 'bool': item[key] = value === 1; break;
        case 'json': item[key] = JSON.parse(value as string); break;
        default: item[key] = value;
      }
    }
    return item as T;
  }
}

export class Store {
  private readonly db: DatabaseSync;

  readonly routineRuns: Table<RoutineRun>;
  readonly routineRunTasks: Table<RoutineRunTask>;
  readonly purchases: Table<Purchase>;
  readonly gifts: Table<Gift>;
  readonly deedInstances: Table<DeedInstance>;
  readonly groupGames: Table<GroupGame>;
  readonly exerciseAssignments: Table<ExerciseAssignment>;
  readonly logs: Table<ActionLog>;
  readonly flowRuns: Table<StoredFlowRun>;
  readonly routineRunPlaces: Table<RoutineRunPlace>;
  readonly helpSeen: Table<HelpSeen>;
  readonly lessonRuns: Table<LessonRun>;
  readonly examSheets: Table<ExamSheet>;
  readonly devices: Table<DeviceRow>;
  readonly pins: Table<PinRow>;

  constructor(file: string, private readonly onChange: () => void = () => {}) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
    this.migrate();

    const db = this.db;
    this.routineRuns = new Table<RoutineRun>(db, 'routine_runs', onChange, {
      id: 'text', userId: 'text', routineId: 'text', kidRoutineId: 'text', startedAt: 'text', totalStars: 'int', completedAt: 'text'
    });
    this.routineRunTasks = new Table<RoutineRunTask>(db, 'routine_run_tasks', onChange, {
      id: 'text', runId: 'text', taskId: 'text', duration: 'int', isOnTime: 'bool', completedAt: 'text'
    });
    this.purchases = new Table<Purchase>(db, 'purchases', onChange, {
      id: 'text', userId: 'text', rewardId: 'text', cost: 'int', createdAt: 'text', status: 'text', resolvedAt: 'text'
    });
    this.gifts = new Table<Gift>(db, 'gifts', onChange, {
      id: 'text', fromUserId: 'text', toUserId: 'text', amount: 'int', createdAt: 'text', status: 'text', resolvedAt: 'text'
    });
    this.deedInstances = new Table<DeedInstance>(db, 'deed_instances', onChange, {
      id: 'text', deedId: 'text', status: 'text', availableAt: 'text', expiresAt: 'text', claimedBy: 'text',
      claimedAt: 'text', attemptedAt: 'text', confirmedAt: 'text', rejectedAt: 'text', starsAwarded: 'int'
    });
    this.groupGames = new Table<GroupGame>(db, 'group_games', onChange, {
      id: 'text', playerIds: 'json', categories: 'json', totalRounds: 'int', currentRound: 'int',
      questionsPerRound: 'int', currentQuestionIndex: 'int', exerciseIds: 'json', answers: 'json',
      startedAt: 'text', completedAt: 'text', totalStarsEarned: 'json', dismissedAt: 'text'
    });
    this.exerciseAssignments = new Table<ExerciseAssignment>(db, 'exercise_assignments', onChange, {
      id: 'text', userId: 'text', exerciseId: 'text', date: 'text', status: 'text', attempts: 'int',
      assignedAt: 'text', completedAt: 'text', starsAwarded: 'int', stepIndex: 'int', mistakes: 'json', extra: 'bool', shown: 'json',
      retryOf: 'text'
    });
    this.flowRuns = new Table<StoredFlowRun>(db, 'flow_runs', onChange, {
      id: 'text', flowId: 'text', steps: 'json', stepIndex: 'int', parentRunId: 'text', startedAt: 'text', stepStartedAt: 'text',
      dismissedBy: 'json', alarmFor: 'json'
    });
    this.routineRunPlaces = new Table<RoutineRunPlace>(db, 'routine_run_places', onChange, {
      id: 'text', taskIndex: 'int', taskStartedAt: 'text', flowRunId: 'text'
    });
    this.helpSeen = new Table<HelpSeen>(db, 'help_seen', onChange, { id: 'text', seenAt: 'text' });
    this.lessonRuns = new Table<LessonRun>(db, 'lesson_runs', onChange, {
      id: 'text', userId: 'text', lessonId: 'text', at: 'int', mistakes: 'json', paid: 'json', choices: 'json',
      startedAt: 'text', updatedAt: 'text', completedAt: 'text', round: 'int'
    });
    this.examSheets = new Table<ExamSheet>(db, 'exam_sheets', onChange, {
      id: 'text', userId: 'text', lessonId: 'text', questions: 'json', answers: 'json', createdAt: 'text', updatedAt: 'text',
      checkedAt: 'text', results: 'json', starsAwarded: 'int'
    });
    this.devices = new Table<DeviceRow>(db, 'devices', onChange, {
      id: 'text', tokenHash: 'text', kind: 'text', userId: 'text', label: 'text', createdAt: 'text', lastSeenAt: 'text'
    });
    this.pins = new Table<PinRow>(db, 'pins', onChange, { id: 'text', salt: 'text', hash: 'text' });
    this.logs = new Table<ActionLog>(db, 'action_logs', () => {}, {
      id: 'text', timestamp: 'text', type: 'text', details: 'json'
    }, 'timestamp, rowid');
  }

  private migrate(): void {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    for (let v = version; v < MIGRATIONS.length; v++) {
      this.transaction(() => {
        const migration = MIGRATIONS[v];
        if (typeof migration === 'string') this.db.exec(migration);
        else migration(this.db);
        this.db.exec(`PRAGMA user_version = ${v + 1}`);
      });
    }
  }

  /** Run `fn` atomically. Nested calls join the outer transaction. */
  transaction<R>(fn: () => R): R {
    if (this.db.isTransaction) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }

  // --- Star balances ---

  /**
   * Whether this database has been used: any star balance, run, deed, exercise, log entry or
   * seen tour (the meta bookkeeping doesn't count). A config may be created from the examples
   * only on a database with no history (see seedConfig in config.ts).
   */
  hasHistory(): boolean {
    const tables = ['user_stars', 'routine_runs', 'routine_run_tasks', 'purchases', 'gifts',
      'deed_instances', 'group_games', 'exercise_assignments', 'action_logs', 'flow_runs',
      'routine_run_places', 'help_seen', 'lesson_runs', 'exam_sheets'];
    const sql = `SELECT ${tables.map(t => `EXISTS (SELECT 1 FROM ${t})`).join(' OR ')} AS used`;
    return (this.db.prepare(sql).get() as { used: number }).used === 1;
  }

  getStars(userId: string): number {
    const row = this.db.prepare('SELECT stars FROM user_stars WHERE userId = ?').get(userId) as { stars: number } | undefined;
    return row?.stars ?? 0;
  }

  setStars(userId: string, stars: number): void {
    this.db.prepare('INSERT INTO user_stars (userId, stars) VALUES (?, ?) ON CONFLICT (userId) DO UPDATE SET stars = excluded.stars').run(userId, stars);
    this.onChange();
  }

  allStars(): Record<string, number> {
    const rows = this.db.prepare('SELECT userId, stars FROM user_stars ORDER BY rowid').all() as { userId: string; stars: number }[];
    return Object.fromEntries(rows.map(r => [r.userId, r.stars]));
  }

  // --- Action log ---

  appendLog(entry: ActionLog): void {
    this.logs.insertNew(entry);
  }

  /** The most recent `limit` log entries, newest first. */
  recentLogs(limit: number): ActionLog[] {
    return this.logs.all(`rowid IN (SELECT rowid FROM action_logs ORDER BY timestamp DESC, rowid DESC LIMIT ?)`, limit).reverse();
  }

  // --- Key/value metadata ---

  getMeta(key: string): string | undefined {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value;
  }

  setMeta(key: string, value: string): void {
    this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  // --- Help tours played ---

  /** Forget one kid's own tours (ids ending in "@<userId>"), or all of them. Returns how many. */
  forgetHelp(userId?: string): number {
    return userId
      ? this.helpSeen.deleteWhere("instr(id, '@') > 0 AND substr(id, instr(id, '@') + 1) = ?", userId)
      : this.helpSeen.deleteWhere('1');
  }

  // --- Whole-state snapshot (admin editor, legacy import) ---

  snapshot(): StateSnapshot {
    return {
      userStars: this.allStars(),
      routineRuns: this.routineRuns.all(),
      routineRunTasks: this.routineRunTasks.all(),
      purchases: this.purchases.all(),
      gifts: this.gifts.all(),
      deedInstances: this.deedInstances.all(),
      groupGames: this.groupGames.all(),
      exerciseAssignments: this.exerciseAssignments.all()
    };
  }

  /** Replace all runtime state with `state` (the action log is kept; nothing stays on screen). */
  replaceState(state: StateSnapshot): void {
    this.transaction(() => {
      this.db.exec(`
        DELETE FROM user_stars; DELETE FROM routine_run_places; DELETE FROM routine_runs; DELETE FROM routine_run_tasks;
        DELETE FROM purchases; DELETE FROM gifts; DELETE FROM deed_instances;
        DELETE FROM group_games; DELETE FROM exercise_assignments;
        DELETE FROM flow_runs;
      `);
      this.onChange();
      this.mergeState(state);
    });
  }

  /** Insert every record of `state` that isn't stored yet; stored records win. */
  mergeState(state: StateSnapshot): void {
    this.transaction(() => {
      const insertStars = this.db.prepare('INSERT INTO user_stars (userId, stars) VALUES (?, ?) ON CONFLICT (userId) DO NOTHING');
      for (const [userId, stars] of Object.entries(state.userStars)) insertStars.run(userId, stars);
      state.routineRuns.forEach(r => this.routineRuns.insertNew(r));
      state.routineRunTasks.forEach(r => this.routineRunTasks.insertNew(r));
      state.purchases.forEach(r => this.purchases.insertNew(r));
      state.gifts.forEach(r => this.gifts.insertNew(r));
      state.deedInstances.forEach(r => this.deedInstances.insertNew(r));
      state.groupGames.forEach(r => this.groupGames.insertNew(r));
      state.exerciseAssignments.forEach(r => this.exerciseAssignments.insertNew(r));
    });
  }
}
