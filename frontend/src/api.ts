import type {
  ActionLog, DeedInstance, ConfigSaveSource, ConfigWarning, DataConfig, Exercise, ExerciseAssignmentWithExercise, Category,
  GroupGame, HistoryPage, Purchase, Gift, StateSnapshot, TriggerResult
} from '@shared/types';
import type { Lesson, LessonRun, ScriptStepResult, LessonSummary } from '@shared/lessons';
import type { ExamSheet } from '@shared/exam';
import { LESSON_MAX_BYTES, UPLOAD_MAX_BYTES, lessonTooBig, uploadFailed, uploadTooBig } from '@shared/uploads';

// REST calls. They report what someone did; the resulting state arrives over
// the WebSocket (GameProvider), so callers never cache what these return. The
// exception is history(): the archive STATE doesn't carry, read a page at a time.

const API_URL = '/api';

export interface ValidationError {
  instancePath: string;
  schemaPath: string;
  keyword: string;
  params: Record<string, unknown>;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors?: ValidationError[];
  // data.json only: what the checks find that a save lets through (duplicate ids, links to nothing, blank
  // names, colours, crons already live; #104)
  warnings?: ConfigWarning[];
}

export interface ScheduleDebug {
  serverTime: string;
  timezone: string;
  serverTimeLocal: string;
  schedules: { id: string; cron: string; targetId?: string; nextRunLocal?: string; error?: string }[];
}

/**
 * A request the server answered with an error: its message, and the HTTP status (a 400 is a refusal with a reason).
 * `reason`: the refusal's kind, where the server sends one for a screen to word it (a group game's start).
 */
export class ApiError extends Error {
  status: number;
  reason?: string;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

// Rejects with an ApiError carrying the server's error message when there is one.
async function send<T>(method: string, path: string, body?: unknown, fallbackError = 'Request failed'): Promise<{ json: T; response: Response }> {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(json?.error || fallbackError, response.status, typeof json?.reason === 'string' ? json.reason : undefined);
  return { json: json as T, response };
}

const request = async <T>(method: string, path: string, body?: unknown, fallbackError?: string) =>
  (await send<T>(method, path, body, fallbackError)).json;

/** A config file's document and the version it is (the GET's X-Config-Version), to send back when saving it. */
export interface Versioned<T> { data: T; version?: string }

/** A config save's answer: the file's new version, which the editor that saved now holds. */
// `data`: the file as saved, when the server migrated an older format to save it (#146)
export interface Saved { success: boolean; version: string; migrated?: { from: number; to: number }; data?: unknown }

// A config save names the version it edited (a newer live one makes it a 409, #33) and which screen it is
const saveQuery = (version: string | undefined, source: ConfigSaveSource, replace = false) =>
  new URLSearchParams({ ...(replace ? { replace: '1' } : {}), ...(version ? { version } : {}), source }).toString();

const post = <T = void>(path: string, body: unknown = {}, error?: string) => request<T>('POST', path, body, error);
const put = <T>(path: string, body: unknown, error?: string) => request<T>('PUT', path, body, error);
const get = <T>(path: string, error?: string) => request<T>('GET', path, undefined, error);

export const api = {
  // Devices and PINs (#181, backend/src/devices.ts). A PIN is four digits; a wrong one is a 401, five in a row a 429.
  touchDevice: () => get<{ id: string | null }>('/device'),
  deviceLogin: (body: { as: 'kid' | 'shared' | 'parent'; userId?: string; pin: string }) =>
    post<{ id: string }>('/device/login', body, 'Κάτι πήγε στραβά. Δοκίμασε ξανά.'),
  deviceUnlock: (pin: string) => post('/device/unlock', { pin }, 'Κάτι πήγε στραβά. Δοκίμασε ξανά.'),
  // keepalive: the page may be on its way out
  deviceLock: () => fetch(`${API_URL}/device/lock`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => undefined),
  logoutDevice: (id: string) => post(`/devices/${id}/logout`, {}, 'Δεν βγήκε η συσκευή'),
  setParentPin: (pin: string) => put<{ success: boolean; id?: string }>('/pins/parent', { pin }, 'Δεν αποθηκεύτηκε το PIN'),
  removeParentPin: () => request<{ success: boolean }>('DELETE', '/pins/parent', undefined, 'Δεν αφαιρέθηκε το PIN'),
  setKidPin: (userId: string, pin: string) => put<{ success: boolean }>(`/pins/kids/${userId}`, { pin }, 'Δεν αποθηκεύτηκε το PIN'),
  removeKidPin: (userId: string) => request<{ success: boolean }>('DELETE', `/pins/kids/${userId}`, undefined, 'Δεν αφαιρέθηκε το PIN'),

  pushNow: (id: string) => post<TriggerResult>('/hooks/push', { id }, 'Failed to push'),

  // Running routines and flows: report what the kid did; the server moves them on.
  completeTask: (runId: string, taskId: string) =>
    post<{ success: boolean, starsAwarded: number }>(`/routine-runs/${runId}/tasks/${taskId}/complete`, {}, 'Failed to complete task'),
  // Close a routine (GLOSSARY.md: Close): the kids' ✕ or reward, or a parent from Σήμερα (#63), the same close;
  // the kids' screens hear it was a parent's
  closeRoutine: (runId: string, by?: 'parent') => post(`/routine-runs/${runId}/close`, by ? { by } : {}, 'Failed to close routine'),
  // On her own device (#181) it ends for her alone; with no kid (a shared screen) for everyone
  dismissAlarm: (runId: string, stepIndex: number, userId?: string) => post(`/flow-runs/${runId}/steps/${stepIndex}/dismiss`, userId ? { userId } : {}, 'Failed to dismiss alarm'),

  // Stars and rewards
  adjustStars: (userId: string, amount: number) =>
    post<{ success: boolean, newTotal: number }>(`/users/${userId}/stars`, { amount }, 'Failed to change stars'),
  buyReward: (userId: string, rewardId: string) => post<Purchase>('/purchases', { userId, rewardId }, 'Failed to buy the reward'),
  handOverPurchase: (id: string) => put<Purchase>(`/purchases/${id}`, { status: 'done' }, 'Failed to hand over the purchase'),
  revokePurchase: (id: string) => put<Purchase>(`/purchases/${id}`, { status: 'revoked' }, 'Failed to revoke the purchase'),

  createGift: (fromUserId: string, toUserId: string, amount: number) =>
    post<Gift>('/gifts', { fromUserId, toUserId, amount }, 'Failed to make the gift'),
  approveGift: (id: string) => put<Gift>(`/gifts/${id}`, { action: 'approve' }, 'Failed to approve the gift'),
  rejectGift: (id: string) => put<Gift>(`/gifts/${id}`, { action: 'reject' }, 'Failed to reject the gift'),
  cancelGift: (id: string) => put<Gift>(`/gifts/${id}`, { action: 'cancel' }, 'Failed to cancel the gift'),

  // What was decided, newest first: the first page, or the one after `before` (a page's `next`)
  history: (before: string | null, userId: string | null) =>
    get<HistoryPage>(`/history?${new URLSearchParams({ ...(before ? { before } : {}), ...(userId ? { userId } : {}) })}`, 'Failed to read the history'),

  // Deeds (chores and achievements)
  claimDeed: (instanceId: string, userId: string) => post<DeedInstance>(`/deeds/${instanceId}/claim`, { userId }, 'Failed to claim deed'),
  attemptDeed: (instanceId: string) => post<DeedInstance>(`/deeds/${instanceId}/attempt`, {}, 'Failed to mark deed as done'),
  confirmDeed: (instanceId: string, stars?: number) => post<DeedInstance>(`/deeds/${instanceId}/confirm`, { stars }, 'Failed to confirm deed'),
  rejectDeed: (instanceId: string) => post<DeedInstance>(`/deeds/${instanceId}/reject`, {}, 'Failed to reject deed'),

  // Config and admin
  // The config the form edited and its version (AppState.configVersion.data, or the one its sheet opened with)
  saveConfig: (config: DataConfig, version: string) =>
    post<Saved>(`/admin/data?${saveQuery(version, 'form')}`, config, 'Failed to save data'),
  // The Advanced JSON editor replaces the whole file on purpose, so it may replace an invalid one
  // (replace=1; the server keeps the invalid file beside). The forms never do. Fixing a file that
  // doesn't parse ('advanced-fix') names no version: there is no live one it was edited from.
  saveRawConfig: (data: unknown, version?: string, source: ConfigSaveSource = 'advanced') =>
    post<Saved>(`/admin/data?${saveQuery(version, source, true)}`, data, 'Failed to save data'),
  getConfigText: () => get<{ text: string }>('/admin/data/text', 'Failed to read data.json').then(r => r.text),
  validateConfig: (data: unknown) => post<ValidationResult>('/admin/validate', data, 'Failed to validate config'),
  // The forms' raw cron field: why the scheduler can't read it, or null (#89; backend/src/cron.ts reads it)
  validateCron: (cron: string) => post<{ error: string | null }>('/admin/validate-cron', { cron }, 'Failed to check the cron'),
  // The whole runtime state and its version (X-State-Version, #98). A save names the version it was opened
  // with: if the state changed since (a deed confirmed, a task done), the server refuses it with a 409.
  getRawState: () => send<StateSnapshot>('GET', '/admin/state', undefined, 'Failed to fetch state')
    .then(({ json, response }): Versioned<StateSnapshot> => ({ data: json, version: response.headers.get('X-State-Version') ?? undefined })),
  saveRawState: (data: unknown, version?: string) =>
    post<Saved>(`/admin/state?${new URLSearchParams({ ...(version ? { version } : {}), source: 'advanced' })}`, data, 'Failed to save state'),
  validateState: (data: unknown) => post<ValidationResult>('/admin/validate-state', data, 'Failed to validate state'),
  getRawExercises: () => send<unknown>('GET', '/admin/exercises', undefined, 'Failed to fetch exercises')
    .then(({ json, response }): Versioned<unknown> => ({ data: json, version: response.headers.get('X-Config-Version') ?? undefined })),
  saveRawExercises: (data: unknown, version?: string, source: ConfigSaveSource = 'advanced') =>
    post<Saved>(`/admin/exercises?${saveQuery(version, source, true)}`, data, 'Failed to save exercises'),
  validateExercises: (data: unknown) => post<ValidationResult>('/admin/validate-exercises', data, 'Failed to validate exercises'),
  getExercisesText: () => get<{ text: string }>('/admin/exercises/text', 'Failed to read exercises.json').then(r => r.text),
  getSchema: (name: 'data' | 'state') => get<object>(`/admin/schema/${name}`, 'Failed to fetch schema'),
  getExerciseSchema: () => get<object>('/exercises/schema', 'Failed to fetch exercise schema'),
  listUploads: () => get<string[]>('/admin/uploads/list', 'Failed to list uploads'),
  getScheduleDebug: () => get<ScheduleDebug>('/debug/schedule', 'Failed to fetch schedule debug info'),
  getDebugLogs: () => get<ActionLog[]>('/debug/logs', 'Failed to fetch debug logs'),

  // One file up to UPLOAD_MAX_BYTES (shared/uploads.ts, #107). A bigger one is refused here, before it crosses
  // the Wi-Fi only to be refused by the backend or nginx. Every failure reads in Greek and names the file
  // (uploadFailed, from the status alone: the backend's words come from the same functions).
  uploadFile: async (file: File): Promise<{ success: boolean, url: string, filename: string }> => {
    if (file.size > UPLOAD_MAX_BYTES) throw new ApiError(uploadTooBig(file.name), 413);
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch(`${API_URL}/admin/upload`, { method: 'POST', body: formData })
      .catch(() => { throw new ApiError(uploadFailed(file.name, 'no answer'), 0); });
    if (!response.ok) throw new ApiError(uploadFailed(file.name, { status: response.status }), response.status);
    return response.json();
  },

  // Exercises
  getExercises: (category?: string) => get<Exercise[]>(category ? `/exercises?category=${category}` : '/exercises', 'Failed to fetch exercises'),
  getCategories: () => get<Category[]>('/exercises/categories', 'Failed to fetch the categories'),
  // The group game (📚): started from the setup, answered in turns, closed with ✕
  startGroupGame: (playerIds: string[], categories: string[], totalRounds: number, questionsPerRound: number) =>
    post<GroupGame>('/group-games', { playerIds, categories, totalRounds, questionsPerRound }, 'Failed to start the group game'),
  answerGroupGame: (gameId: string, userId: string, exerciseId: string, answer: unknown) =>
    post<{ correct: boolean, earnedStars: number, game: GroupGame }>(`/group-games/${gameId}/answer`, { userId, exerciseId, answer }, 'Failed to submit answer'),
  // A running game is cancelled; a finished one is taken off the screens (its record stays)
  closeGroupGame: (gameId: string) => request<void>('DELETE', `/group-games/${gameId}`, undefined, 'Failed to close the group game'),
  startExtraProblem: (userId: string) =>
    post<ExerciseAssignmentWithExercise>('/exercise-assignments/extra', { userId }, 'Failed to start a problem'),
  // Help tours played (the owl stops offering them), and letting it offer again
  markHelpSeen: (tourIds: string[]) => post('/help/seen', { tourIds }, 'Failed to remember help'),
  resetHelp: (userId?: string) => post<{ reset: number }>('/help/reset', { userId }, 'Failed to reset help'),
  // «Δείξε μου»: a plain exercise closes with its answer shown; a problem names the step on screen (#68)
  revealExerciseAssignment: (assignmentId: string, step?: number) =>
    post<ExerciseAssignmentWithExercise>(`/exercise-assignments/${assignmentId}/reveal`, step === undefined ? {} : { step }, 'Failed to show the answer'),
  // Lessons (shared/lessons.ts): a lesson's text, and the script step she plays in it (where it is: a repeat is a no-op)
  getLesson: (id: string) => get<Lesson>(`/lessons/${id}`, 'Failed to load the lesson'),
  playScriptStep: (id: string, userId: string, at: number, answer?: unknown) =>
    post<ScriptStepResult>(`/lessons/${id}/script-step`, answer === undefined ? { userId, at } : { userId, at, answer }, 'Failed to save the script step'),
  replayLesson: (id: string, userId: string) => post<LessonRun>(`/lessons/${id}/replay`, { userId }, 'Failed to replay the lesson'),
  // A lesson's exam (#155): the sheet she is taking (her unfinished one, or a new draw), and an answer to its question `index`
  openExam: (id: string, userId: string) => post<ExamSheet>(`/lessons/${id}/exam`, { userId }, 'Failed to open the exam'),
  answerExam: (id: string, userId: string, sheetId: string, index: number, answer: unknown) =>
    post<ExamSheet>(`/lessons/${id}/exam/answer`, { userId, sheetId, index, answer }, 'Failed to save the answer'),
  // A package from tools/lessons, in place of any lesson with its id; the server's refusal reads in Greek
  importLesson: async (file: File): Promise<{ lesson: LessonSummary; replaced: boolean }> => {
    if (file.size > LESSON_MAX_BYTES) throw new ApiError(lessonTooBig(file.name), 413);
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch(`${API_URL}/admin/lessons`, { method: 'POST', body: formData })
      .catch(() => { throw new ApiError(uploadFailed(file.name, 'no answer'), 0); });
    const json = await response.json().catch(() => undefined);
    if (!response.ok) throw new ApiError(json?.error || uploadFailed(file.name, { status: response.status }, lessonTooBig), response.status);
    return json;
  },
  deleteLesson: (id: string) => request<void>('DELETE', `/admin/lessons/${id}`, undefined, 'Failed to delete the lesson'),
  // A parent's reset (#166, GLOSSARY.md: Reset): her place in a lesson back to the start, and one of her exercises of
  // today back to not started; the stars paid stay
  resetLesson: (id: string, userId: string) => post<LessonRun>(`/admin/lessons/${id}/reset`, { userId }, 'Failed to reset the lesson'),
  resetExerciseAssignment: (assignmentId: string, userId: string) =>
    post<ExerciseAssignmentWithExercise>(`/exercise-assignments/${assignmentId}/reset`, { userId }, 'Failed to reset the exercise'),
  answerExerciseAssignment: (assignmentId: string, answer: unknown) =>
    post<{ correct: boolean, starsAwarded: number, assignment: ExerciseAssignmentWithExercise, wrong?: number[] }>(`/exercise-assignments/${assignmentId}/answer`, { answer }, 'Failed to submit answer'),
};
