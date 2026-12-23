import type { LessonRun, LessonSummary } from './lessons';
import type { ExamResult, ExamSheet } from './exam';

export type IconValue = 
  | string 
  | { type: 'emoji'; value: string }  // Unicode emoji character
  | { type: 'image'; value: string }  // Uploaded filename (auto-resolves to /uploads/)
  | { type: 'vector'; content: string };  // Legacy: inline SVG

export interface Task {
  id: string;
  title: string;
  durationSeconds: number;
  icon: IconValue; // Emoji, URL, SVG, or Object
  stars?: number;
  lateStars?: number; // Stars awarded if completed after time runs out (default: 0)
}

// A kid's routine as screens render it (GLOSSARY.md: Kid's routine): its id is the kid's routine's
// (ConfigKidRoutine.id), the rest is its routine's, with its tasks in order.
export interface KidRoutine {
  id: string;
  title: string;
  tasks: Task[];
  themeColor: string;
  icon: IconValue;
  scheduleTime?: string; // HH:mm format (24h)
  cronExpression?: string;
}

export interface User {
  id: string;
  name: string;
  avatar: IconValue; // Emoji, URL, SVG, or Object
  color: string;
  grade?: SchoolGrade;
  problemReading?: ProblemReading;
  forgiveness?: Forgiveness;
  adhd?: boolean;
  stars: number;
  available: number; // stars minus those promised in pending outgoing gifts: what she can spend, give or lose now
  kidRoutines: KidRoutine[];
}

// What a flow's parallel step starts: a kid's routine (by its id, which names the kid) or another flow
export type FlowAction = 
  | { type: 'routine'; kidRoutineId: string }
  | { type: 'flow'; flowId: string };

export interface AlarmProps {
  sound?: string | { type: 'upload'; value: string };
  title?: string;
  message?: string;
  icon?: string;
  dismissText?: string;
}

export type FlowStep = 
  | { type: 'alarm'; props: AlarmProps }
  | { type: 'routine'; kidRoutineId: string }
  | { type: 'parallel'; actions: FlowAction[] };

export interface Flow {
  id: string;
  steps: FlowStep[];
}

// A flow that is running (server state). `steps` is copied from the config at
// start, so a config edit can't change a run halfway.
export interface FlowRun {
  id: string;
  flowId: string;
  steps: FlowStep[];
  stepIndex: number; // current step: an alarm waits for dismissal, a parallel step for its routines and flows
  parentRunId?: string; // set when started by a parallel step of another run
  startedAt: string;
  stepStartedAt?: string; // when it entered the current step (runs started before it was recorded: startedAt)
  // While it waits at an alarm, the kids the alarm is for: those of the routines its next steps
  // start, through sub-flows, up to the next alarm, in config order; empty: everyone.
  // Computed for clients (db.ts flowRunsView), not stored.
  userIds?: string[];
}

// A routine run on screen (server state, AppState.routineRuns), at most one per kid: the run (its row in
// routine_runs, RoutineRun) and where it is on screen (its row in routine_run_places, RoutineRunPlace).
export type RoutineRunOnScreen = RoutineRun & { kidRoutineId: string } & Omit<RoutineRunPlace, 'id'>;

// What starting a kid's routine, a flow or 'alarm' answers (POST /api/hooks/push, «Ξεκίνα τώρα»); `type` as a
// schedule names its target. A kid already in a routine keeps it: skipped, with the run on screen (runningId).
export type TriggerResult =
  | { success: true; skipped: true; type: 'routine'; id: string; runningId: string }
  | { success: true; type: 'routine' | 'flow'; id: string }
  // A flow that ended at once, with nothing of it on screen: its routines busy or done today, or (`cycle`)
  // a flow it starts was its own start, refused (#121)
  | { success: true; type: 'flow'; id: string; nothingStarted: true; cycle: boolean };

export interface Reward {
  id: string;
  title: string;
  cost: number;
  icon: IconValue;
}

// A reward a kid bought, waiting for a parent to hand it over (GLOSSARY.md: Purchase)
export interface Purchase {
  id: string;
  userId: string;
  rewardId: string;
  cost: number;
  createdAt: string;
  status: 'pending' | 'done' | 'revoked';
  resolvedAt?: string; // when a parent gave it or revoked it (absent on purchases resolved before #34)
}

// Stars a kid gives another kid, held until a parent approves (GLOSSARY.md: Gift)
export interface Gift {
  id: string;
  fromUserId: string;
  toUserId: string;
  amount: number;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  resolvedAt?: string;
}

// Deeds (GLOSSARY.md): what a kid reports and a parent confirms, of two kinds: a chore and an achievement
export type DeedKind = 'chore' | 'achievement';

export interface Deed {
  id: string;
  title: string;
  icon: IconValue;
  defaultStars: number;
  availabilityCron: string; // Cron expression for when the deed becomes available (e.g., "0 8 * * *" for 8am daily)
  expirationHours: number; // Hours after availability when the deed expires
  eligibleUsers?: string[]; // Optional: restrict to specific user IDs. If omitted, all users can claim.
  kind?: DeedKind; // 'chore' (the default): a job around the house; 'achievement': something done outside the app (at school, out)
}

export type DeedInstanceStatus = 'available' | 'claimed' | 'attempted' | 'confirmed' | 'rejected' | 'expired';

export interface DeedInstance {
  id: string;
  deedId: string;
  status: DeedInstanceStatus;
  availableAt: string; // ISO timestamp when the deed became available
  expiresAt: string; // ISO timestamp when the deed expires
  claimedBy?: string; // User ID who claimed this deed
  claimedAt?: string; // ISO timestamp
  attemptedAt?: string; // ISO timestamp when user marked as done
  confirmedAt?: string; // ISO timestamp when parent confirmed
  rejectedAt?: string; // ISO timestamp when parent rejected
  starsAwarded?: number; // Stars awarded (can differ from defaultStars)
}

// Enriched deed with instance for frontend display
export interface DeedWithInstance extends Deed {
  instance?: DeedInstance;
}

// --- Exercises: the daily set and the group game ---

// A group of the group game's questions (GLOSSARY.md: Category), listed in exercises.json's `categories`
export interface Category {
  id: string;
  label: string;
  icon?: IconValue;
}

export type CategoryId = string; // a Category's id

export interface BaseExercise {
  id: string;
  type: string;
  category: CategoryId;
  title: string;
  body?: string;
  figure?: IconValue;
  stars: number;
  userIds?: string[]; // If set, only these users can play this exercise
  template?: boolean;
  generatorParams?: any;
  source?: string; // where in the textbooks it comes from: «Μαθηματικά Γ΄, κεφ. 4: Πολλαπλασιασμός, προπαίδεια (Ι)»
  // #71, the pools' own items (tools/problem-gen writes them): the chapter or lesson of shared/curriculum.ts
  // it needs («12», «2.3»), what it is about (shared/curriculum.ts TOPICS) and how hard, 1 to 3
  chapter?: string;
  topic?: string;
  difficulty?: 1 | 2 | 3;
}

export interface MultipleChoiceExercise extends BaseExercise {
  type: 'multiple-choice';
  question: string;
  options: string[];
  correctIndex: number;
}

export interface MatchPairsExercise extends BaseExercise {
  type: 'match-pairs';
  pairs: { left: string; right: string }[];
}

export interface OrderingExercise extends BaseExercise {
  type: 'ordering';
  items: { id: string; content: string }[]; // ordered sequence
}

export interface TrueFalseExercise extends BaseExercise {
  type: 'true-false';
  question: string;
  correctValue: boolean;
}

export interface FillBlankExercise extends BaseExercise {
  type: 'fill-blank';
  textWithGaps: string; // e.g., "The capital of France is {0}."
  options: string[]; // word bank
  correctAnswers: string[]; // values for gaps
}

export interface NumberInputExercise extends BaseExercise {
  type: 'number-input';
  question: string;
  correctValue: number;
}

// A word problem solved in steps, as the Ε' book teaches it (ch. 1.3): tell what we
// know from what we seek, plan, solve, check. Each step is checked on its own.
//
// The story marks the phrases the "tag" step asks about: [25 ευρώ|known],
// [Πόσα μπαλόνια|sought], [γενέθλιά του|extra] (in the story, but not needed).
export type ProblemRole = 'known' | 'sought' | 'extra';
export type ProblemPhase = 'read' | 'plan' | 'solve' | 'check';

interface ProblemStepBase {
  phase: ProblemPhase;
  prompt: string;
  hint?: string; // shown after a wrong try
  story?: string; // replaces the story while this step is on screen (e.g. without its numbers)
}

// Tap the marked phrases of the story as "known" or "sought"; untapped means not needed.
// Answer: one role per marked phrase, in story order.
export interface ProblemTagStep extends ProblemStepBase { kind: 'tag' }

// Answer: the index of the chosen option.
export interface ProblemChoiceStep extends ProblemStepBase {
  kind: 'choice';
  options: string[];
  correctIndex: number;
}

// One number per row, e.g. "Μπάλες βόλεϊ και ποδοσφαίρου: 200 − 80 =" [120].
// Answer: the numbers, in row order.
export interface ProblemNumbersStep extends ProblemStepBase {
  kind: 'numbers';
  rows: { label: string; answer: number; unit?: string }[];
}

// Put the items in order; `items` is the correct order. Answer: the items as ordered.
export interface ProblemOrderStep extends ProblemStepBase {
  kind: 'order';
  items: string[];
}

// Paint the story freehand, word by word: nothing is marked on screen. `targets` are the
// story's marked phrases, in order, as words of storyWords(story) (shared/problems.ts):
// the core words a painting must cover and the phrase's whole span.
// Answer: { known, sought, extra? } word indexes (extra: the unneeded ones, on "paint-all").
// Wrong: target indexes, -1 = too much. On "marked" it plays as a tag step. A tag step
// plays as paint on the painting rungs, its targets derived from the marks.
export interface ProblemPaintStep extends ProblemStepBase {
  kind: 'paint';
  targets: { role: ProblemRole; words: number[]; span: [number, number]; need?: number }[];
}

// Work it out her own way: pick two numbers she has, an operation, and the result. The
// step carries the story's quantities and how they relate (out = a op b), so every
// calculation can be read back: what it found, or that it means nothing here.
// Answer: { lines: [{ x, op, y, result }] }, the lines that find the answer; or, as it
// happens, a calculation she got wrong: { lines (hers so far), slip: { x, op, y, result } }.
export interface ProblemCalcStep extends ProblemStepBase {
  kind: 'calc';
  quantities: { id: string; value: number; label: string; unit?: string }[];
  relations: { out: string; op: '+' | '−' | '×' | ':'; a: string; b: string }[];
  given: string[]; // what the story says
  sought: string;
}

export type ProblemStep = ProblemTagStep | ProblemChoiceStep | ProblemNumbersStep | ProblemOrderStep | ProblemPaintStep | ProblemCalcStep;

export interface ProblemExercise extends BaseExercise {
  type: 'problem';
  story: string;
  steps: ProblemStep[];
}

// The answer to one step of a problem assignment.
export interface ProblemStepAnswer {
  step: number;
  value: unknown;
}

export type Exercise =
  | MultipleChoiceExercise
  | MatchPairsExercise
  | OrderingExercise
  | TrueFalseExercise
  | FillBlankExercise
  | NumberInputExercise
  | ProblemExercise;

export type ExerciseAnswerStatus = 'correct' | 'incorrect';

export interface ExerciseAnswer {
  exerciseId: string;
  status: ExerciseAnswerStatus;
  answeredAt: string;
  earnedStars: number;
}

// --- Daily Exercise Assignments (per-user, like the deed instances) ---

export type ExerciseAssignmentStatus = 'pending' | 'completed';

export interface ExerciseAssignment {
  id: string;
  userId: string;
  exerciseId: string;
  date: string; // Local date (YYYY-MM-DD) the assignment belongs to
  status: ExerciseAssignmentStatus;
  attempts: number;
  assignedAt: string; // ISO timestamp
  completedAt?: string; // ISO timestamp
  starsAwarded?: number;
  stepIndex?: number; // problems: the step on screen (the ones before it are solved)
  mistakes?: number[]; // problems: wrong tries per step
  extra?: boolean; // a problem the kid asked for, on top of the daily set
  // The steps shown worked, in the order shown (#68): a problem's «💡 Δείξε μου» (at the tap) and the
  // step Αυστηρό shows worked after its tries; a plain exercise's answer is step 0 («Δείξε μου», or
  // Αυστηρό closing it after its tries). Absent means none (rows from before #68 read so too).
  // Ιστορικό shows it; paying never reads it.
  shown?: number[];
  // A retry (#136): the id of the assignment with a step shown worked that this one makes her do herself,
  // with an item of the same kind. It plays by Αυστηρό's rules whatever her rung (shared/forgiveness.ts,
  // rungOf). Absent means not a retry (every row from before #136).
  retryOf?: string;
}

// Enriched assignment with the exercise definition for frontend display
export interface ExerciseAssignmentWithExercise extends ExerciseAssignment {
  exercise?: Exercise;
  revision?: boolean; // from a lower grade's pool, as revision (#49): her card says «Επανάληψη»
}

// A group game (GLOSSARY.md: Group game): kids answer its questions in turns on one screen
export interface GroupGame {
  id: string;
  playerIds: string[];
  categories: string[];
  totalRounds: number;
  currentRound: number;
  questionsPerRound: number;
  currentQuestionIndex: number;
  exerciseIds: string[]; // its questions, drawn when it starts
  answers: Record<string, ExerciseAnswer[]>; // keyed by userId
  startedAt: string;
  completedAt?: string;
  totalStarsEarned: Record<string, number>; // keyed by userId
  dismissedAt?: string; // a finished game closed with «Επιστροφή»: kept, no longer on the screens
}

// --- Runtime history (persisted in the backend database) ---

// One go at a kid's routine, from its start to its close (GLOSSARY.md: Routine run): on screen while it runs
// (with its RoutineRunPlace), history after. Kept for good, as is each task done in it (RoutineRunTask).
export interface RoutineRun {
  id: string;
  userId: string;
  routineId: string; // the routine (ConfigRoutine.id)
  kidRoutineId?: string; // the kid's routine it was started as (absent on runs from before #146 slice 3)
  startedAt: string;
  totalStars: number; // stars earned so far
  completedAt?: string; // every task done; the reward shows until a screen closes it
}

// Where a routine run on screen is: its current task, since when, and the flow run waiting for it. Its row
// goes when the run closes; the run stays.
export interface RoutineRunPlace {
  id: string; // the run's (RoutineRun.id)
  taskIndex: number;
  taskStartedAt: string;
  flowRunId?: string; // the flow run waiting for this routine
}

// A task done in a routine run
export interface RoutineRunTask {
  id: string;
  runId: string;
  taskId: string;
  duration: number; // seconds
  isOnTime: boolean;
  completedAt: string;
}

export interface ActionLog {
  id: string;
  timestamp: string;
  type: string;
  details: unknown;
}

// A help tour played on the kids' screens, so the owl stops offering it. The id names the
// tour, and ends in "@<userId>" for a tour of a kid's own screen ("store@u2"). Not history:
// it isn't part of the state snapshot.
export interface HelpSeen {
  id: string;
  seenAt: string;
}

// Full runtime state, in the shape of the legacy state.json. Used by the admin
// state editor and by the one-time import from state.json.
export interface StateSnapshot {
  userStars: Record<string, number>;
  routineRuns: RoutineRun[];
  routineRunTasks: RoutineRunTask[];
  purchases: Purchase[];
  gifts: Gift[];
  deedInstances: DeedInstance[];
  groupGames: GroupGame[];
  exerciseAssignments: ExerciseAssignment[];
}

// --- Config (data.json, as described by data.schema.json) ---

// Δημοτικό: 1 = Α' … 6 = ΣΤ'. Picks the daily exercise pool.
export type SchoolGrade = 1 | 2 | 3 | 4 | 5 | 6;

// How a kid reads a word problem, a ladder every problem plays on (its first step, tag
// or paint): "marked" taps pre-marked phrases; "paint" paints the story freehand, the
// unneeded facts greyed out for her once she's right; "paint-all" paints those too.
export type ProblemReading = 'marked' | 'paint' | 'paint-all';

// How much mistakes cost, a ladder too (shared/forgiveness.ts): "forgiving" lets her try
// again as often as she likes, "unforgiving" gives two tries a step.
export type Forgiveness = 'forgiving' | 'unforgiving';

export interface ConfigUser {
  id: string;
  name: string;
  avatar: IconValue;
  color: string;
  grade?: SchoolGrade;
  problemReading?: ProblemReading; // default "marked"
  forgiveness?: Forgiveness; // default "forgiving"
  // Her lessons play their ADHD path (shared/lessons.ts LessonProfile: breaks to move, think first…); unset, the plain one
  adhd?: boolean;
  // #71: how far her class has got, per book (a chapter or lesson id of shared/curriculum.ts), set by a
  // parent; unset, the pace of the book for today. Her daily set comes only from what that reaches.
  progress?: { maths?: string; language?: string };
  // The hardest her exercises are while there are enough (1 easy … 3 hard); unset, all
  difficulty?: 1 | 2 | 3;
}

export interface ConfigTask {
  id: string;
  title: string;
  icon: IconValue;
  stars: number;
  lateStars?: number;
}

export interface ConfigRoutine {
  id: string;
  title: string;
  themeColor: string;
  icon: IconValue;
}

export interface RoutineTask {
  id: string;
  routineId: string;
  taskId: string;
  order: number;
  durationSeconds: number;
}

// A routine given to one kid (GLOSSARY.md: Kid's routine): what a schedule, a flow, a push or «Ξεκίνα τώρα» starts
export interface ConfigKidRoutine {
  id: string;
  userId: string;
  routineId: string;
}

export interface Schedule {
  id: string;
  cron: string;
  type: 'routine' | 'flow';
  targetId: string;
}

/** data.json's format version (#146): backend/src/configMigrations.ts brings an older file forward to it. */
export const DATA_SCHEMA_VERSION = 3;

export interface DataConfig {
  schemaVersion: typeof DATA_SCHEMA_VERSION;
  users: ConfigUser[];
  tasks: ConfigTask[];
  routines: ConfigRoutine[];
  routineTasks: RoutineTask[];
  kidRoutines: ConfigKidRoutine[];
  flows: Flow[];
  schedules: Schedule[];
  rewards: Reward[];
  deeds?: Deed[];
  settings: { timezone: string; exercisesPerDay?: number; extraProblemsPerDay?: number; alarmMinutes?: number };
}

// --- Realtime protocol (backend -> frontend WebSocket messages) ---
//
// State: clients render AppState and nothing else. The server sends the whole
// of it on connect and again after every change, and clients replace what they
// have. There is no patching, so a client can't drift: the last STATE message
// it received is the truth.
//
// Events: one-off effects (the deed toasts). They never carry state that isn't
// also in AppState.
//
// HEARTBEAT: sent every few seconds so a client can tell a dead link from a
// quiet one and reconnect.

// Which screen saved a config file, as POST /api/admin/{data,exercises}?source= names it and the action log
// (CONFIG_SAVED) records it: the Ρυθμίσεις forms, the Advanced JSON editor, that editor fixing a file that
// doesn't parse; 'api' for anything that names none (scripts, curl).
export type ConfigSaveSource = 'form' | 'advanced' | 'advanced-fix' | 'api';
export const CONFIG_SAVE_SOURCES: readonly ConfigSaveSource[] = ['form', 'advanced', 'advanced-fix', 'api'];

// What the server finds in data.json that data.schema.json can't see (backend/src/configChecks.ts). `path` is
// the field's JSON pointer in data.json, `id` the item's id, `message` what the parents' page says (Greek).
export type ConfigWarning = CronWarning | CheckWarning;

// A schedule's cron or a deed's availabilityCron that passes the schema (its characters) but that the
// scheduler (backend/src/cron.ts) can't read, such as «99 20 * * *» (#89); `error` is cron-parser's reason.
// The one kind a save is refused for when it brings one in.
export interface CronWarning {
  path: string;
  kind: 'schedule' | 'deed';
  id: string;
  cron: string;
  error: string;
  message: string;
}

// The other checks (#104), warnings only: a save that brings one in goes through. `list` is the data.json
// list the item is in, `field` the field the problem is in, `value` that field's value. Kinds:
// - duplicate-id: a second item with an id already in its list, or a flow with a kid's routine's id (the two
//   share one namespace: schedules, pushes and «Ξεκίνα τώρα» name either);
// - missing-link: an id that names nothing (a kid, routine, task, kid's routine or flow);
// - blank: a kid's name or a title that is only spaces;
// - colour: neither a theme token (shared/themeColours.ts), a hex, a CSS colour function nor a named colour;
// - flow-cycle (#121): flows that start each other before any wait; at the action that closes the cycle
//   (`value`, the flow it starts), which the engine refuses (FLOW_CYCLE);
// - reserved-id (#121): a kid's routine or a flow whose id is «alarm», which schedules and pushes never start.
export interface CheckWarning {
  path: string;
  kind: 'duplicate-id' | 'missing-link' | 'blank' | 'colour' | 'flow-cycle' | 'reserved-id';
  list: ConfigList;
  id: string;
  field: string;
  value: string;
  message: string;
}

/** The lists of data.json whose items have an id. */
export type ConfigList = 'users' | 'tasks' | 'routines' | 'routineTasks' | 'kidRoutines' | 'flows' | 'schedules' | 'rewards' | 'deeds';

export interface AppState {
  // The build the server runs (#147): the commit the release was built from (the images' BUILD_ID), 'dev' when
  // not built by the release workflow. A page renders only a STATE from its own build (index.html's
  // <meta name="build">); from another it keeps its last screen and reloads once nginx serves that build
  // (frontend/src/context/build.ts). 'dev' never reloads.
  build: string;
  config: DataConfig; // the live data.json
  // The versions of the live data.json (the one in `config`, read with it) and exercises.json: a short hash
  // of each file's text. A screen that saves a config file sends the version it edited (?version=), and the
  // server refuses a save over a newer one with a 409 (#33).
  configVersion: { data: string; exercises: string };
  // data.json or exercises.json is invalid on disk: the last valid version stays live, or, when the file
  // couldn't be read since the start (emptyFallback), an empty one. Saving is off until it is fixed.
  configError: { message: string; errors: unknown[]; file: string; emptyFallback: boolean } | null;
  // What the checks find in the live data.json (#89, #104): the file loaded and is live, but, until it is
  // fixed, an unreadable cron never fires, a duplicate kid shares another's stars, a link to nothing starts
  // nothing... Saving stays on.
  configWarnings: ConfigWarning[];
  users: User[]; // config users with their balance and their kid's routines
  // STATE carries the current world, never the archive (#34). Purchases and gifts: every pending one,
  // whatever its age, those decided in the last HISTORY_DAYS (by resolvedAt, else createdAt), and, for
  // purchases, each kid's last LAST_REWARDS_GIVEN given whatever their age (her store lists them).
  // Newest first. They name kids and rewards by id (look them up in `users` and `config.rewards`).
  // Everything decided, of any age, is read a page at a time from GET /api/history (HistoryPage).
  purchases: Purchase[];
  gifts: Gift[];
  deedInstances: DeedInstance[]; // open ones, plus ones closed in the last 24h
  groupGames: GroupGame[]; // running group games, then those finished in the last 30 minutes and not closed
  exerciseAssignments: ExerciseAssignmentWithExercise[]; // today's
  flowRuns: FlowRun[];
  routineRuns: RoutineRunOnScreen[];
  helpSeen: string[]; // help tours already played (see HelpSeen)
  // The lessons library (shared/lessons.ts): what each lesson is, not its text (GET /api/lessons/:id), and
  // each kid's place in the ones she opened. Bounded by the library's size, which a parent keeps.
  lessons: LessonSummary[];
  lessonRuns: LessonRun[];
  // A lesson's exam (shared/exam.ts, #155): the exam sheets being taken (at most one per kid and lesson), and per kid
  // and lesson how her exam goes, for the parents (kids × lessons, like the runs)
  examSheets: ExamSheet[];
  examResults: ExamResult[];
  // The devices the server knows (#181, GLOSSARY.md: Device) and who has a PIN. Never a token, its hash or a PIN's hash.
  // Bounded by the browsers the family logs in (a device unseen for DEVICE_DROP_DAYS is dropped).
  devices: Device[];
  pins: PinsView;
}

// A device (#181): a browser the server knows by its cookie. `kid`: her device, shows only `userId`; `shared`: shows
// every kid, as before, but a parent logged it so; `parent`: shows every kid and may open /parent. `label` says what
// it is, from the user agent: 'android', 'iphone', 'ipad', 'computer' or 'other' (the screens say it in Greek).
export type DeviceKind = 'kid' | 'shared' | 'parent';
export interface Device {
  id: string;
  kind: DeviceKind;
  userId?: string; // the kid, for kind 'kid'
  label: string;
  createdAt: string;
  lastSeenAt: string;
  // A kid's or shared device a parent unlocked /parent on, for 15 minutes from her last action: the page follows this
  unlocked?: true;
}
// Who has a PIN, never the PIN: `parent` the parents' (none: the whole thing is off, every device is as before),
// `kids` the ids of the kids who have one
export interface PinsView { parent: boolean; kids: string[] }
export const DEVICE_DROP_DAYS = 400;

// STATE's window for decided purchases and gifts, in days, and how many rewards given per kid it keeps
// whatever their age. Anything added to AppState is bounded by time or count like this, never by how long
// the family has used the app (backend/test/stateSize.test.ts holds the budget).
export const HISTORY_DAYS = 30;
export const LAST_REWARDS_GIVEN = 10;

// What was decided (Ιστορικό), from GET /api/history?before=<next>&limit=<n>&userId=<kid>: purchases given
// or revoked, gifts approved, rejected or cancelled, deeds confirmed or rejected (the database keeps those
// for 7 days), exercises finished (#68: daily and extra, not the group game), newest first by `at`, the
// time it was decided. `next` is the cursor of the following page, null on the last one.
export type HistoryEntry = { at: string } & (
  | { kind: 'purchase'; purchase: Purchase }
  | { kind: 'gift'; gift: Gift }
  | { kind: 'deed'; instance: DeedInstance }
  // `exercise` is null when its id is no longer in the pools
  | { kind: 'exercise'; assignment: ExerciseAssignment; exercise: ExerciseSummary | null });

// What Ιστορικό shows of an exercise, rather than the whole of it: `steps` for a problem
export interface ExerciseSummary {
  title: string;
  category: string;
  type: Exercise['type'];
  stars: number;
  steps?: number;
}

export interface HistoryPage {
  entries: HistoryEntry[];
  next: string | null;
}

export interface DeedEventPayload {
  instanceId: string;
  deedId: string;
  deedTitle?: string;
  userId?: string;
}

export type ServerEvent =
  | { type: 'DEED_CONFIRMED'; payload: DeedEventPayload & { starsAwarded: number } }
  | { type: 'DEED_REJECTED'; payload: DeedEventPayload }
  | { type: 'DEED_EXPIRED'; payload: DeedEventPayload }
  // A parent closed a kid's routine from /parent (#63; GLOSSARY.md: Close): her lane on the kids' screens says
  // so. Sent before the STATE without the run; kidRoutineId is the run's (as RoutineRun.kidRoutineId).
  | { type: 'ROUTINE_CLOSED_BY_PARENT'; payload: { runId: string; userId: string; kidRoutineId: string } };

// DEVICE: sent once to a socket, first thing after it connects: the id of the device its cookie names (#181), null for
// none. A page finds itself in STATE's `devices` by it.
export type ServerMessage = { type: 'STATE'; payload: AppState } | { type: 'HEARTBEAT' } | { type: 'DEVICE'; payload: { id: string | null } } | ServerEvent;
