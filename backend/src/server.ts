import Fastify, { FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { promises as fs } from 'fs';
import path from 'path';
import { pipeline } from 'stream';
import util from 'util';
import { createWriteStream } from 'fs';
import { CONFIG_SAVE_SOURCES, StateSnapshot } from '../../shared/types';
import { LESSON_MAX_BYTES, UPLOAD_MAX_BYTES, lessonTooBig, uploadBroke, uploadNoFile, uploadTooBig } from '../../shared/uploads';

// Import shared database layer
import {
  store, sync, triggerAction, completeTask, closeRoutine, closeStaleRoutines, expireAlarms, dismissAlarm, history,
  readLastLogs, MAX_LOGS, awardStars, takeStars, buyReward, resolvePurchase, createGift, resolveGift, StarsError, UPLOADS_DIR, getDeedsWithInstances, claimDeed,
  attemptDeed, confirmDeed, rejectDeed, readExercises, readCategories,
  writeRawExercises, writeRawConfig, ConfigConflict, type ConfigSave, startGroupGame, GameRefusal, answerGroupGame,
  closeGroupGame, gameResultsLeaving, getGroupGame, generateDeedInstances, expireDeeds, cleanupOldDeedInstances,
  logAction, getExerciseAssignments, answerExerciseAssignment, revealExerciseAssignment, resetExerciseAssignment, startExtraProblem, usersView,
  stateText, replaceState, StateConflict, logConfigReload, ensureDailyAssignments, markHelpSeen, resetHelp, cronDue
} from './db';
import { config, configError, configWarnings, dataConfig, exercisesConfig, reloadConfig, seedConfig, watchConfig } from './config';
import { importLegacy } from './migrate';
import { migrateSnapshot } from './stateMigrations';
import { HEARTBEAT_MS } from './sync';
import { BACKUP_CRON, BACKUP_DIR, BACKUP_TIMEOUT_MS, DB_FILE, LOGS_FILE, STATE_FILE } from './paths';
import { BackupJob, scheduleBackups } from './backupSchedule';
import { check, dataSchema, exercisesSchema, stateSchema } from './schemas';
import { cronError, nextCronRun } from './cron';
import {
  answerBody, AnswerBody, claimBody, ClaimBody, closeBody, CloseBody, dismissBody, DismissBody, confirmBody, ConfirmBody, gameAnswerBody, GameAnswerBody, gameBody, GameBody,
  helpResetBody, HelpResetBody, helpSeenBody, HelpSeenBody, pushBody, PushBody, revealBody, RevealBody, purchaseBody, PurchaseBody, purchaseStatusBody,
  PurchaseStatusBody, starsBody, StarsBody, timeBody, TimeBody, giftActionBody, GiftActionBody, giftBody, GiftBody,
  userBody, UserBody, validateCronBody, ValidateCronBody, scriptStepBody, ScriptStepBody, examAnswerBody, ExamAnswerBody,
  loginBody, LoginBody, pinBody, PinBody
} from './bodies';
import {
  DeviceError, cookieFor, deviceFrom, dropStaleDevices, firstParentPin, lock, login, logout, mayParent, parentPinMovedOutside,
  parentPinSet, removePin, setPin, tokenFrom, touch, unlock, expireUnlocks, onUnlockChange, renewUnlock, watchPins
} from './devices';
import { LessonError, answerExam, deleteLesson, getLesson, importLesson, lessonFile, openExamSheet, playScriptStep, replayLesson, resetLesson } from './lessons';

const pump = util.promisify(pipeline);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DateTime } = require('luxon');

// Request bodies are checked against their schema (bodies.ts) with strict types: "5" is not taken for 5
// (Fastify's default would coerce it). Only bodies have schemas, so params and query strings are untouched.
const server = Fastify({ logger: true, ajv: { customOptions: { coerceTypes: false } } });

type Id = { id: string };
type InstanceId = { instanceId: string };

// A body that doesn't match its schema is a 400 { error: 'body/amount must be integer' } (the shape api.ts
// reads), before the handler runs, so it changes nothing. Every other error goes on to Fastify's own handler.
// A refusal of the devices and PINs (devices.ts) is its status with the reason in Greek
server.setErrorHandler((error, request, reply) => {
  if (error instanceof DeviceError) return reply.code(error.status).send({ error: error.message });
  if ((error as { validation?: unknown }).validation) return reply.code(400).send({ error: (error as Error).message });
  throw error;
});

onUnlockChange(() => sync.changed()); // an unlock beginning or ending is in STATE
// A parent acting from a device she unlocked keeps it unlocked (15 minutes from her last request)
server.addHook('onRequest', async (request) => { renewUnlock(request.headers.cookie); });

/** The routes only a parent may use (#181): true when the request may, else it has sent a 403. Off while no parent PIN exists. */
function requireParent(request: { headers: { cookie?: string } }, reply: FastifyReply): boolean {
  if (mayParent(request.headers.cookie)) return true;
  reply.code(403).send({ error: 'Χρειάζεται ο PIN του γονιού.', needsParent: true });
  return false;
}

// Scheduler Logic
async function checkSchedules(date: Date) {
  const { schedules, settings } = config();
  const timezone = settings?.timezone || 'Europe/Athens';
  
  const localTime = DateTime.fromJSDate(date).setZone(timezone).toFormat('yyyy-MM-dd HH:mm:ss');
  console.log(`Checking schedules for: ${localTime} (${timezone})`);
  
  // Check regular schedules (flows, routines). A cron it can't read is SCHEDULE_CRON_ERROR, once per
  // schedule and cron (cronDue); SCHEDULE_ERROR is a schedule that matched and failed to start, every time.
  for (const schedule of schedules) {
    const due = cronDue(schedule.cron, date, timezone,
      { key: `schedule:${schedule.id}`, type: 'SCHEDULE_CRON_ERROR', details: { scheduleId: schedule.id } });
    if (!due) continue;
    try {
      console.log(`Triggering schedule ${schedule.id} for target ${schedule.targetId}`);
      logAction('SCHEDULE_MATCH', { scheduleId: schedule.id, targetId: schedule.targetId, cron: schedule.cron, time: localTime });
      triggerAction(schedule.targetId, `schedule:${schedule.id}`);
    } catch (err) {
      console.error(`Error starting schedule ${schedule.id}:`, err);
      logAction('SCHEDULE_ERROR', { scheduleId: schedule.id, error: (err as Error).message });
    }
  }
  
  // Generate new deed instances based on their cron schedules
  try {
    const newInstances = generateDeedInstances();
    if (newInstances.length > 0) {
      console.log(`Generated ${newInstances.length} new deed instance(s)`);
    }
  } catch (err) {
    console.error('Error generating deed instances:', err);
    logAction('DEED_GENERATION_ERROR', { error: (err as Error).message });
  }
  
  // Expire overdue deeds
  try {
    const { expired, notified } = expireDeeds();
    if (expired.length > 0) {
      console.log(`Expired ${expired.length} deed(s), notified ${notified.length} user(s)`);
    }
  } catch (err) {
    console.error('Error expiring deeds:', err);
    logAction('DEED_EXPIRATION_ERROR', { error: (err as Error).message });
  }
  
  // Stop alarms that rang too long, and close routines left open on an earlier day
  try {
    expireAlarms();
  } catch (err) {
    console.error('Error expiring alarms:', err);
  }
  try {
    closeStaleRoutines();
  } catch (err) {
    console.error('Error closing stale routines:', err);
  }

  // Draw today's exercise assignments once the day changes
  try {
    await ensureDailyAssignments();
  } catch (err) {
    console.error('Error drawing exercise assignments:', err);
  }

  // Cleanup old instances once per hour (at minute 0)
  if (new Date().getMinutes() === 0) {
    try {
      const removed = cleanupOldDeedInstances();
      if (removed > 0) {
        console.log(`Cleaned up ${removed} old deed instance(s)`);
      }
    } catch (err) {
      console.error('Error cleaning up deed instances:', err);
      logAction('DEED_CLEANUP_ERROR', { error: (err as Error).message });
    }
  }
}

// Enable CORS
server.register(cors, {
  origin: true,
});

// Enable WebSocket. STATE is the whole world as JSON, sent to every screen on every change: deflated
// (permessage-deflate, when the browser offers it; Vite's proxy and nginx pass it through) it is a fifth.
server.register(websocket, { options: { perMessageDeflate: true } });

// Multipart, for /api/admin/upload: a file stops at UPLOAD_MAX_BYTES (shared/uploads.ts, #107). Left unset it
// would stop at Fastify's bodyLimit (1 MiB), and the route would keep the cut file as if it were whole.
server.register(multipart, { limits: { fileSize: UPLOAD_MAX_BYTES } });

// Enable Static for Uploads
server.register(fastifyStatic, {
  root: UPLOADS_DIR,
  prefix: '/uploads/',
});

// Health check
server.get('/health', async () => {
  return { status: 'ok', time: new Date().toISOString() };
});

// User routes: users with their star balance and their assigned routines
server.get('/api/users', async () => usersView());

// Star operations refused with a reason (StarsError) answer with its status and text; the parent's toasts show it.
async function refusable<T>(reply: FastifyReply, operation: () => T) {
  try {
    return operation();
  } catch (err) {
    if (err instanceof StarsError) return reply.code(err.status).send({ error: err.message });
    throw err;
  }
}

// Parent: add (or, with a negative amount, take away) stars
server.post<{ Params: Id; Body: StarsBody }>('/api/users/:id/stars', { schema: { body: starsBody } }, async (request, reply) => {
  const { id } = request.params;
  const { amount } = request.body;
  if (amount === 0) return reply.code(400).send({ error: 'amount must be a non-zero integer' });
  return refusable(reply, () => amount > 0 ? awardStars(id, amount) : takeStars(id, -amount));
});

// Flow routes
server.get('/api/flows', async (request, reply) => {
  try {
    return config().flows;
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ error: 'Internal Server Error', details: (error as Error).message });
  }
});

// Rewards routes
server.get('/api/rewards', async (request, reply) => {
  try {
    return config().rewards;
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ error: 'Internal Server Error', details: (error as Error).message });
  }
});

// Deeds routes
server.get('/api/deeds', async (request, reply) => {
  try {
    const { userId } = request.query as { userId?: string };
    const { deeds, instances } = getDeedsWithInstances(userId);
    return { deeds, instances };
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ error: 'Internal Server Error', details: (error as Error).message });
  }
});

server.post<{ Params: InstanceId; Body: ClaimBody }>('/api/deeds/:instanceId/claim', { schema: { body: claimBody } }, async (request, reply) => {
  try {
    const { instanceId } = request.params;
    const { userId } = request.body;

    const instance = claimDeed(instanceId, userId);
    return instance;
  } catch (error) {
    request.log.error(error);
    const message = (error as Error).message;
    if (message.includes('not found')) {
      return reply.code(404).send({ error: message });
    }
    if (message.includes('not available') || message.includes('not eligible') || message.includes('expired')) {
      return reply.code(400).send({ error: message });
    }
    return reply.code(500).send({ error: 'Internal Server Error', details: message });
  }
});

server.post('/api/deeds/:instanceId/attempt', async (request, reply) => {
  try {
    const { instanceId } = request.params as { instanceId: string };
    
    const instance = attemptDeed(instanceId);
    return instance;
  } catch (error) {
    request.log.error(error);
    const message = (error as Error).message;
    if (message.includes('not found')) {
      return reply.code(404).send({ error: message });
    }
    if (message.includes('must be claimed')) {
      return reply.code(400).send({ error: message });
    }
    return reply.code(500).send({ error: 'Internal Server Error', details: message });
  }
});

server.post<{ Params: InstanceId; Body: ConfirmBody }>('/api/deeds/:instanceId/confirm', { schema: { body: confirmBody } }, async (request, reply) => {
  try {
    const { instanceId } = request.params;
    const { stars } = request.body;

    const instance = confirmDeed(instanceId, stars);
    return instance;
  } catch (error) {
    request.log.error(error);
    if (error instanceof StarsError) return reply.code(error.status).send({ error: error.message });
    const message = (error as Error).message;
    if (message.includes('not found')) {
      return reply.code(404).send({ error: message });
    }
    if (message.includes('must be attempted') || message.includes('no claimer')) {
      return reply.code(400).send({ error: message });
    }
    return reply.code(500).send({ error: 'Internal Server Error', details: message });
  }
});

server.post('/api/deeds/:instanceId/reject', async (request, reply) => {
  try {
    const { instanceId } = request.params as { instanceId: string };
    
    const instance = rejectDeed(instanceId);
    return instance;
  } catch (error) {
    request.log.error(error);
    const message = (error as Error).message;
    if (message.includes('not found')) {
      return reply.code(404).send({ error: message });
    }
    if (message.includes('must be attempted')) {
      return reply.code(400).send({ error: message });
    }
    return reply.code(500).send({ error: 'Internal Server Error', details: message });
  }
});

// What was decided, a page at a time, newest first (Ιστορικό): ?before=<the previous page's next>&limit=&userId=
server.get('/api/history', async (request, reply) => {
  const { before, limit, userId } = request.query as { before?: string; limit?: string; userId?: string };
  const n = limit === undefined ? undefined : Number(limit);
  if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= 100)) return reply.code(400).send({ error: 'limit must be 1-100' });
  if (before !== undefined && !/^[^|]+\|[^|]+$/.test(before)) return reply.code(400).send({ error: 'before must be a page\'s next' });
  return await history({ before, limit: n, userId: userId || undefined });
});

// Purchases: a kid buys a reward, a parent hands it over or revokes it
server.post<{ Body: PurchaseBody }>('/api/purchases', { schema: { body: purchaseBody } }, async (request, reply) => {
  const { userId, rewardId } = request.body;
  return refusable(reply, () => buyReward(userId, rewardId));
});

server.put<{ Params: Id; Body: PurchaseStatusBody }>('/api/purchases/:id', { schema: { body: purchaseStatusBody } }, async (request, reply) => {
  const { id } = request.params;
  const { status } = request.body;
  return refusable(reply, () => resolvePurchase(id, status));
});

// Gifts: a kid gives stars, a parent approves or rejects, the kid may cancel
server.post<{ Body: GiftBody }>('/api/gifts', { schema: { body: giftBody } }, async (request, reply) => {
  const { fromUserId, toUserId, amount } = request.body;
  return refusable(reply, () => createGift(fromUserId, toUserId, amount));
});

server.put<{ Params: Id; Body: GiftActionBody }>('/api/gifts/:id', { schema: { body: giftActionBody } }, async (request, reply) => {
  const { id } = request.params;
  const { action } = request.body;
  return refusable(reply, () => resolveGift(id, action));
});

// Admin: Upload file. Every answer but the 200 is { error } in Greek, naming the file (shared/uploads.ts),
// and a file that didn't arrive whole is never kept (#107).
server.post('/api/admin/upload', async (request, reply) => {
  let name: string | undefined;
  let filepath: string | undefined;
  try {
    const data = await request.file();
    if (!data) {
      return reply.code(400).send({ error: uploadNoFile });
    }
    name = data.filename;

    const filename = `${Date.now()}-${data.filename}`;
    filepath = path.join(UPLOADS_DIR, filename);

    await pump(data.file, createWriteStream(filepath));
    // Over the limit, busboy stops the stream there and marks it truncated: what was written is a cut
    // file (a song that stops short), so it goes, and the page shows why.
    if (data.file.truncated) {
      await fs.unlink(filepath).catch(() => {});
      return reply.code(413).send({ error: uploadTooBig(data.filename) });
    }

    const protocol = request.protocol;
    const host = request.hostname;
    const url = `${protocol}://${host}/uploads/${filename}`;

    return reply.code(200).send({ success: true, url, filename });
  } catch (error) {
    // The body stopped mid-file (connection dropped) or the write failed (disk full): what was written is cut
    request.log.error(error);
    if (filepath) await fs.unlink(filepath).catch(() => {});
    return reply.code(500).send({ error: uploadBroke(name) });
  }
});

// Lessons (lessons.ts). A refusal (LessonError) answers its status and Greek text; the screens show it.
async function lessonRoute<T>(reply: FastifyReply, operation: () => T) {
  try {
    return operation();
  } catch (err) {
    if (err instanceof LessonError) return reply.code(err.status).send({ error: err.message });
    throw err;
  }
}

// Admin: import a lesson package (a zip from tools/lessons), in place of any lesson with its id
server.post('/api/admin/lessons', async (request, reply) => {
  const data = await request.file({ limits: { fileSize: LESSON_MAX_BYTES } });
  if (!data) return reply.code(400).send({ error: uploadNoFile });
  const zip = await data.toBuffer().catch(() => null);
  if (!zip || data.file.truncated) return reply.code(413).send({ error: lessonTooBig(data.filename) });
  return lessonRoute(reply, () => importLesson(new Uint8Array(zip)));
});

server.delete<{ Params: Id }>('/api/admin/lessons/:id', async (request, reply) =>
  lessonRoute(reply, () => { deleteLesson(request.params.id); return { success: true }; }));

// A lesson's text (STATE carries only what the library lists) and its images
server.get<{ Params: Id }>('/api/lessons/:id', async (request, reply) => lessonRoute(reply, () => getLesson(request.params.id)));

server.get<{ Params: { id: string; '*': string } }>('/api/lessons/:id/files/*', async (request, reply) => {
  const file = lessonFile(request.params.id, request.params['*']);
  if (!file) return reply.code(404).send({ error: 'Not found' });
  return reply.sendFile(path.basename(file), path.dirname(file));
});

// A kid plays a script step of a lesson: where it is (a repeat is a no-op), with her answer when it asks one
server.post<{ Params: Id; Body: ScriptStepBody }>('/api/lessons/:id/script-step', { schema: { body: scriptStepBody } }, async (request, reply) =>
  lessonRoute(reply, () => playScriptStep(request.params.id, request.body.userId, request.body.at, request.body.answer)));

// A replay («Από την αρχή»)
server.post<{ Params: Id; Body: UserBody }>('/api/lessons/:id/replay', { schema: { body: userBody } }, async (request, reply) =>
  lessonRoute(reply, () => replayLesson(request.params.id, request.body.userId)));

// A parent's reset (#166, Ρυθμίσεις → Μαθήματα): her place in the lesson back to the start, her open exam sheet dropped
server.post<{ Params: Id; Body: UserBody }>('/api/admin/lessons/:id/reset', { schema: { body: userBody } }, async (request, reply) =>
  lessonRoute(reply, () => resetLesson(request.params.id, request.body.userId)));

// A lesson's exam (#155): the sheet she is taking (her unfinished one, or a new draw), and an answer to one of its
// questions (by index: a repeat is a no-op; the last marks them all)
server.post<{ Params: Id; Body: UserBody }>('/api/lessons/:id/exam', { schema: { body: userBody } }, async (request, reply) =>
  lessonRoute(reply, () => openExamSheet(request.params.id, request.body.userId)));

server.post<{ Params: Id; Body: ExamAnswerBody }>('/api/lessons/:id/exam/answer', { schema: { body: examAnswerBody } }, async (request, reply) =>
  lessonRoute(reply, () => answerExam(request.params.id, request.body.userId, request.body.sheetId, request.body.index, request.body.answer)));

// Push hook («Ξεκίνα τώρα», /?push=<id>): start exactly this kid's routine, flow or 'alarm', now.
// It answers triggerAction's result ({ skipped, runningId } when the kid is already in a routine).
// Simulating a minute, every schedule due in it, is POST /api/debug/time.
server.post<{ Body: PushBody }>('/api/hooks/push', { schema: { body: pushBody } }, async (request, reply) => {
  const { id } = request.body;
  logAction('PUSH_HOOK', { id });
  return triggerAction(id, 'push_hook') ?? reply.code(404).send({ error: 'Entity not found' });
});

// What kids do on a running routine or flow (see "ROUTINES AND FLOWS ON SCREEN" in db.ts).
// Each is idempotent, so two devices reporting the same action is harmless.
server.post('/api/routine-runs/:runId/tasks/:taskId/complete', async (request, reply) => {
  const { runId, taskId } = request.params as { runId: string, taskId: string };
  const result = completeTask(runId, taskId);
  return result.success ? result : reply.code(409).send(result);
});

// A parent's close on /parent (Σήμερα) sends { by: 'parent' } (#63): the same close, and her lane says so.
server.post<{ Body: CloseBody }>('/api/routine-runs/:runId/close', {
  schema: { body: closeBody },
  preValidation: async (request) => { request.body ??= {}; }, // no body at all: the kids' close, as before
}, async (request) => {
  const { runId } = request.params as { runId: string };
  return { success: closeRoutine(runId, request.body.by) };
});

server.post<{ Body: DismissBody }>('/api/flow-runs/:runId/steps/:stepIndex/dismiss', {
  schema: { body: dismissBody },
  preValidation: async (request) => { request.body ??= {}; }, // no body at all: ends for everyone, as before
}, async (request) => {
  const { runId, stepIndex } = request.params as { runId: string, stepIndex: string };
  return { success: dismissAlarm(runId, Number(stepIndex), request.body.userId) };
});

// Debug endpoint to simulate time
// Debug: take a backup now, the way the daily one runs (a child process; see the action log)
let backups: BackupJob | null = null;
server.post('/api/debug/backup', async (request, reply) => {
  if (!backups) return reply.code(503).send({ error: 'The backup schedule is not running yet' });
  return { started: backups.run('debug') };
});

server.post<{ Body: TimeBody }>('/api/debug/time', { schema: { body: timeBody } }, async (request, reply) => {
  const { time } = request.body;

  const timezone = config().settings?.timezone || 'Europe/Athens';

  let date: Date;
  if (time.includes('T')) {
    date = new Date(time);
  } else {
    const [hours, minutes] = time.split(':').map(Number);
    const now = DateTime.now().setZone(timezone);
    const target = now.set({ hour: hours, minute: minutes, second: 0, millisecond: 0 });
    date = target.toJSDate();
  }

  if (isNaN(date.getTime())) return reply.code(400).send({ error: 'Invalid time format' });

  await checkSchedules(date);
  return { success: true, simulatedTime: date.toISOString() };
});

// Debug endpoint to check schedule status
server.get('/api/debug/schedule', async (request, reply) => {
  const { schedules: configuredSchedules, settings } = config();
  const timezone = settings?.timezone || 'Europe/Athens';
  const now = new Date();
  
  const localTime = DateTime.fromJSDate(now).setZone(timezone).toFormat('yyyy-MM-dd HH:mm:ss');
  
  const schedules = configuredSchedules.map(s => {
    try {
      const next = nextCronRun(s.cron, timezone, now);
      const nextLocal = DateTime.fromJSDate(next).setZone(timezone).toFormat('yyyy-MM-dd HH:mm:ss');
      
      return {
        id: s.id,
        cron: s.cron,
        targetId: s.targetId,
        nextRun: next.toISOString(),
        nextRunLocal: nextLocal
      };
    } catch (e) {
      return {
        id: s.id,
        cron: s.cron,
        error: (e as Error).message
      };
    }
  });

  return {
    serverTime: now.toISOString(),
    timezone,
    serverTimeLocal: localTime,
    schedules
  };
});

// Admin: Get raw data.json
server.get('/api/admin/data', async (request, reply) => {
  const { value, version } = dataConfig.current();
  reply.header('X-Config-Version', version);
  return value;
});

// Admin: Validate config as a save would (the Advanced editor's pre-check, ConfigFile.validate): the schema,
// then the crons it brings in that the scheduler can't read are `errors` (the save would be refused); every
// other problem the checks find (configChecks.ts: duplicate ids, links to nothing, blank names, colours, and
// crons already live) is a `warning`, which the save lets through (#104)
server.post('/api/admin/validate', async (request, reply) => {
  try {
    const { error, warnings } = dataConfig.validate(request.body, 'Invalid config');
    return error ? { valid: false, errors: error.errors, warnings } : { valid: true, warnings };
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ error: 'Validation failed', details: (error as Error).message });
  }
});

// The forms' raw cron field (#89): can the scheduler read it, as a save would check it? { error: null } when it
// can, else why not, in a line the field shows. The schema's shape first (five fields of digits, *, -, comma
// and /), then cron.ts, the one reader.
const CRON_PATTERN = new RegExp((dataSchema.schema as { properties: { schedules: { items: { properties: { cron: { pattern: string } } } } } })
  .properties.schedules.items.properties.cron.pattern);
server.post<{ Body: ValidateCronBody }>('/api/admin/validate-cron', { schema: { body: validateCronBody } }, async request => {
  const { cron } = request.body;
  if (!CRON_PATTERN.test(cron)) return { error: 'Χρειάζονται 5 πεδία (λεπτό ώρα μέρα μήνας μέρα-εβδομάδας) με ψηφία, *, -, κόμμα και /' };
  return { error: cronError(cron) };
});

// Admin: Validate state against schema
server.post('/api/admin/validate-state', async (request, reply) => {
  try {
    const error = check(stateSchema, migrateSnapshot(request.body), 'Invalid state');
    return error ? { valid: false, errors: error.errors } : { valid: true };
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ error: 'Validation failed', details: (error as Error).message });
  }
});

// Admin: Validate exercises.json against schema
server.post('/api/admin/validate-exercises', async (request, reply) => {
  try {
    const error = check(exercisesSchema, request.body, 'Invalid exercises');
    return error ? { valid: false, errors: error.errors } : { valid: true };
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ error: 'Validation failed', details: (error as Error).message });
  }
});

// How a screen saves a config file (ConfigSave in db.ts):
// `?replace=1`: replace the file even though it is invalid on disk (the Advanced
// JSON editor only; the invalid file is kept beside). See ConfigFile.save.
// `?version=`: the version it edited (AppState.configVersion, or the GET's
// X-Config-Version); a newer live one makes it a 409 that writes nothing (#33).
// `?source=`: which screen (form, advanced, advanced-fix), for the log; else 'api'.
function configSave(request: { query: unknown }, route: string): ConfigSave {
  const { replace, version, source } = request.query as { replace?: string; version?: string; source?: string };
  return {
    replace: replace === '1',
    version: version || undefined,
    source: CONFIG_SAVE_SOURCES.find(s => s === source) ?? 'api',
    route,
  };
}

/** A refused config save: 409 { error, conflict } when another save came first, else 400 { error }. */
function refusedSave(reply: FastifyReply, error: unknown) {
  return error instanceof ConfigConflict
    ? reply.code(409).send({ error: error.message, conflict: true })
    : reply.code(400).send({ error: (error as Error).message });
}

// Admin: data.json's text as it is on disk, to fix a file the server couldn't read
server.get('/api/admin/data/text', async (request, reply) => {
  const text = dataConfig.text();
  return text === null ? reply.code(404).send({ error: 'data.json not found' }) : { text };
});

// Admin: Update data.json
// A text in an older format (an old backup's, #146) is migrated and saved in the current one: the answer then
// says so (`migrated`) and carries the config as saved (`data`), for the editor to show what is now live.
server.post('/api/admin/data', async (request, reply) => {
  const { value, from, to } = dataConfig.migrate(request.body);
  const error = check(dataSchema, value, 'Validation failed');
  if (error) {
    return reply.code(400).send({ error: error.message, errors: error.errors });
  }
  try {
    const version = writeRawConfig(request.body, configSave(request, 'POST /api/admin/data'));
    return from === to ? { success: true, version } : { success: true, version, migrated: { from, to }, data: dataConfig.get() };
  } catch (error) {
    // Stale (another save came first: logged as CONFIG_SAVE_STALE), refused while data.json on disk
    // is invalid, or the write failed
    if (!(error instanceof ConfigConflict)) request.log.error(error);
    return refusedSave(reply, error);
  }
});

// Admin: Get validation status
server.get('/api/admin/validation-status', async (request, reply) => {
  // State lives in the database now, so there is no state file to be invalid.
  return {
    config: configError(),
    warnings: configWarnings(), // what the checks find in the live data.json (configChecks.ts; #89, #104)
    state: null
  };
});

// Admin: Get action logs
server.get('/api/debug/logs', async (request, reply) => {
  return readLastLogs(MAX_LOGS);
});

// Admin: Get data schema
server.get('/api/admin/schema/data', async (request, reply) => {
  return dataSchema.schema;
});

// Admin: Get state schema
server.get('/api/admin/schema/state', async (request, reply) => {
  return stateSchema.schema;
});

// Admin: List uploaded files
server.get('/api/admin/uploads/list', async (request, reply) => {
  try {
    const files = await fs.readdir(UPLOADS_DIR);
    return files.filter(f => !f.startsWith('.'));
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ error: 'Failed to list uploads' });
  }
});

// ============================================
// EXERCISES: THE GROUP GAME'S QUESTIONS AND CATEGORIES, AND THE GROUP GAME
// ============================================

server.get('/api/exercises', async (request, reply) => {
  const { category } = request.query as { category?: string };
  const exercises = readExercises();
  return category ? exercises.filter(e => e.category === category) : exercises;
});

server.get('/api/exercises/categories', async (request, reply) => {
  return readCategories();
});

server.get('/api/exercises/schema', async (request, reply) => {
  return exercisesSchema.schema;
});

// Admin: Raw exercises CRUD
// The document and, in X-Config-Version, the version it is: the one to send back with ?version=
server.get('/api/admin/exercises', async (request, reply) => {
  const { value, version } = exercisesConfig.current();
  reply.header('X-Config-Version', version);
  return value;
});

server.get('/api/admin/exercises/text', async (request, reply) => {
  const text = exercisesConfig.text();
  return text === null ? reply.code(404).send({ error: 'exercises.json not found' }) : { text };
});

server.post('/api/admin/exercises', async (request, reply) => {
  try {
    return { success: true, version: writeRawExercises(request.body, configSave(request, 'POST /api/admin/exercises')) };
  } catch (error) {
    return refusedSave(reply, error);
  }
});

// The group game (📚, GLOSSARY.md: Group game): started from the setup, answered in turns, closed with ✕
server.post<{ Body: GameBody }>('/api/group-games', { schema: { body: gameBody } }, async (request, reply) => {
  try {
    const { playerIds, categories, totalRounds, questionsPerRound } = request.body;
    return startGroupGame(playerIds, categories, totalRounds, questionsPerRound);
  } catch (error) {
    // A refusal says why in Greek, with the reason the setup words it by (GroupGameSetup.tsx)
    if (error instanceof GameRefusal) return reply.code(400).send({ error: error.message, reason: error.reason });
    throw error;
  }
});

server.get('/api/group-games/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const game = getGroupGame(id);
  if (!game) return reply.code(404).send({ error: 'Game not found' });
  return game;
});

server.post<{ Params: Id; Body: GameAnswerBody }>('/api/group-games/:id/answer', { schema: { body: gameAnswerBody } }, async (request, reply) => {
  try {
    const { id } = request.params;
    const { userId, exerciseId, answer } = request.body;
    return answerGroupGame(id, userId, exerciseId, answer);
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

server.delete('/api/group-games/:id', async (request, reply) => {
  try {
    const { id } = request.params as { id: string };
    closeGroupGame(id);
    return { success: true };
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

// ============================================
// DAILY EXERCISE ASSIGNMENTS (per-user)
// ============================================

// Today's assignments (lazily generated), enriched with exercise definitions
server.get('/api/exercise-assignments', async (request, reply) => {
  try {
    const { userId } = request.query as { userId?: string };
    return await getExerciseAssignments(userId);
  } catch (error) {
    return reply.code(500).send({ error: (error as Error).message });
  }
});

// A kid asks for one more problem (see startExtraProblem)
server.post<{ Body: UserBody }>('/api/exercise-assignments/extra', { schema: { body: userBody } }, async (request, reply) => {
  try {
    const { userId } = request.body;
    return await startExtraProblem(userId);
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

// Answer an assignment
server.post<{ Params: Id; Body: AnswerBody }>('/api/exercise-assignments/:id/answer', { schema: { body: answerBody } }, async (request, reply) => {
  try {
    const { id } = request.params;
    const { answer } = request.body;
    const result = await answerExerciseAssignment(id, answer);
    return result;
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

// «Δείξε μου»: a plain exercise after a wrong try closes, paying nothing; a problem's step on screen
// is recorded as shown (see revealExerciseAssignment)
server.post<{ Params: Id; Body: RevealBody }>('/api/exercise-assignments/:id/reveal', { schema: { body: revealBody } }, async (request, reply) => {
  try {
    const { id } = request.params;
    return await revealExerciseAssignment(id, request.body.step);
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

// A parent's reset (#166, Σήμερα): one of a kid's exercises of today back to not started (see resetExerciseAssignment)
server.post<{ Params: Id; Body: UserBody }>('/api/exercise-assignments/:id/reset', { schema: { body: userBody } }, async (request, reply) => {
  try {
    return resetExerciseAssignment(request.params.id, request.body.userId);
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

// Help tours played on the kids' screens (the owl stops offering them), and a reset
server.post<{ Body: HelpSeenBody }>('/api/help/seen', { schema: { body: helpSeenBody } }, async (request, reply) => {
  try {
    markHelpSeen(request.body.tourIds);
    return { ok: true };
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

server.post<{ Body: HelpResetBody }>('/api/help/reset', {
  schema: { body: helpResetBody },
  preValidation: async (request) => { request.body ??= {}; }, // no body at all: every tour, as before
}, async (request) => {
  const { userId } = request.body;
  return { reset: resetHelp(userId || undefined) };
});

// Admin: Get the full runtime state (from the database, in state.json shape), with its version in
// X-State-Version: the hash of exactly this text (#98)
server.get('/api/admin/state', async (request, reply) => {
  const { text, version } = stateText();
  return reply.header('X-State-Version', version).type('application/json; charset=utf-8').send(text);
});

// Admin: Replace the full runtime state. `?version=`: the X-State-Version it was edited from; if the state
// changed since, a 409 that writes nothing (#98). None: not checked. `?source=advanced`: the editor, for the
// log; else 'api'.
server.post('/api/admin/state', async (request, reply) => {
  // A snapshot saved before a rename (#146: chores as deeds) is brought forward first, so it loads as it was
  const state = migrateSnapshot(request.body);
  const error = check(stateSchema, state, 'State validation failed');
  if (error) {
    return reply.code(400).send({ error: error.message, errors: error.errors });
  }
  const { version, source } = request.query as { version?: string; source?: string };
  try {
    const saved = replaceState(state as StateSnapshot, {
      version: version || undefined,
      source: source === 'advanced' ? 'advanced' : 'api',
    });
    return { success: true, version: saved };
  } catch (err) {
    if (err instanceof StateConflict) return reply.code(409).send({ error: err.message, conflict: true });
    request.log.error(err);
    return reply.code(500).send({ error: 'Failed to update state' });
  }
});

// ---- Devices and PINs (#181, devices.ts) ----

const userAgentOf = (request: { headers: Record<string, unknown> }) => request.headers['user-agent'] as string | undefined;
const setCookie = (reply: FastifyReply, token: string) => { reply.header('Set-Cookie', cookieFor(token)); };

// A page load: who is this device? Renews its cookie (Max-Age counts from here) and says when it was seen
server.get('/api/device', async (request, reply) => {
  const device = deviceFrom(request.headers.cookie);
  if (!device) return { id: null };
  touch(device);
  setCookie(reply, tokenFrom(request.headers.cookie)!);
  return { id: device.id };
});

server.post<{ Body: LoginBody }>('/api/device/login', { schema: { body: loginBody } }, async (request, reply) => {
  const { device, token } = login(deviceFrom(request.headers.cookie), request.body, userAgentOf(request));
  setCookie(reply, token);
  return { id: device.id };
});

// /parent on a kid's or shared device: the parents' PIN opens it for a while. On a device not logged in, the same PIN
// is a parent's login, for good (the page sends it to /api/device/login as 'parent').
server.post<{ Body: PinBody }>('/api/device/unlock', { schema: { body: pinBody } }, async (request) => {
  const device = deviceFrom(request.headers.cookie);
  if (!device) throw new DeviceError(400, 'Αυτή η συσκευή δεν έχει μπει.');
  unlock(device, request.body.pin);
  return { success: true };
});

server.post('/api/device/lock', async (request) => {
  const device = deviceFrom(request.headers.cookie);
  if (device) lock(device.id);
  return { success: true };
});

server.post<{ Params: Id }>('/api/devices/:id/logout', async (request, reply) => {
  if (!requireParent(request, reply)) return;
  logout(request.params.id, deviceFrom(request.headers.cookie)?.id);
  sync.changed();
  return { success: true };
});

// The parents' PIN: the first one is set by whoever is on /parent (it is open today), and turns the whole thing on
server.put<{ Body: PinBody }>('/api/pins/parent', { schema: { body: pinBody } }, async (request, reply) => {
  if (!parentPinSet()) {
    const { device, token } = firstParentPin(deviceFrom(request.headers.cookie), request.body.pin, userAgentOf(request));
    if (token) setCookie(reply, token);
    return { success: true, id: device.id };
  }
  if (!requireParent(request, reply)) return;
  setPin('parent', request.body.pin);
  return { success: true };
});

// Removing it turns the whole thing off again: every device is as before
server.delete('/api/pins/parent', async (request, reply) => {
  if (!requireParent(request, reply)) return;
  removePin('parent');
  return { success: true };
});

server.put<{ Params: Id; Body: PinBody }>('/api/pins/kids/:id', { schema: { body: pinBody } }, async (request, reply) => {
  if (!requireParent(request, reply)) return;
  setPin(request.params.id, request.body.pin);
  return { success: true };
});

server.delete<{ Params: Id }>('/api/pins/kids/:id', async (request, reply) => {
  if (!requireParent(request, reply)) return;
  removePin(request.params.id);
  return { success: true };
});

// WebSocket for real-time events
server.register(async (fastify) => {
  fastify.get('/ws', { websocket: true }, async (connection, request) => {
    fastify.log.info('Client connected via WebSocket');
    const device = deviceFrom(request.headers.cookie);
    touch(device);
    // The DEVICE message first, to this socket alone, then the current state
    sync.connect(connection, { type: 'DEVICE', payload: { id: device?.id ?? null } });

    connection.on('close', () => {
      fastify.log.info('Client disconnected');
      sync.disconnect(connection);
    });
  });
});

const start = async () => {
  try {
    // First start on a database: import the legacy JSON files (read-only).
    const legacy = importLegacy(store, { stateFile: STATE_FILE, logsFile: LOGS_FILE });
    console.log(legacy.imported
      ? `Imported legacy ${STATE_FILE} and ${LOGS_FILE} into the database`
      : `Legacy files already imported at ${legacy.importedAt}`);

    // A new install starts from the example config; a live one that lost its file doesn't
    const seed = seedConfig(store.hasHistory());
    seed.seeded.forEach(file => console.log(`Created ${file} from its example (a new install)`));
    seed.missing.forEach(file => console.error(
      `!!! ${file} is MISSING, and this database has history: not creating it from the example. ` +
      `Restore it (e.g. from backups/); until then the parents' page shows the error.`));

    const change = reloadConfig();
    logConfigReload(change, { startup: true }); // a file written forward to the current format (#146)
    change?.files.forEach(f => f.type === 'migrated' && console.log(f.error
      ? `!!! ${f.file} is in an older format (v${f.from}): running on it migrated to v${f.to}, but it could not be written forward: ${f.error}`
      : `Migrated ${f.file} from format v${f.from} to v${f.to}; the old file is kept as ${f.keptAs}`));
    // An alarm left ringing while the server was down doesn't come back late
    expireAlarms();
    if (change?.type === 'invalid') {
      console.error('Config is invalid; running with an empty config until it is fixed:', change.error);
    }
    await ensureDailyAssignments();
    watchConfig(change => {
      logConfigReload(change); // a hand edit on disk is in the action log (#98); the startup reload above only its migrations
      if (change.type === 'updated') {
        console.log('Config changed on disk; reloaded');
      } else {
        console.error('Config changed on disk but is invalid; keeping the last valid config:', change.error);
      }
      sync.changed(); // clients get the new config, or the error
    });
    
    setInterval(() => sync.heartbeat(), HEARTBEAT_MS);
    watchPins();

    // The daily backup, in a child process (backupSchedule.ts)
    backups = scheduleBackups({ cron: BACKUP_CRON, dir: BACKUP_DIR, dbFile: DB_FILE, timeoutMs: BACKUP_TIMEOUT_MS, log: logAction });

    // Start the real scheduler: one tick per wall-clock minute, driven by epoch time only.
    // Do not use node-cron: its getNextMatch() runs backwards after the October DST
    // fall-back (node-cron#624) and spins the process until the OOM killer ends it.
    let gamesCheckedAt = new Date();
    const tick = () => {
      const now = new Date(Math.floor(Date.now() / 60000) * 60000);
      checkSchedules(now).catch(err => console.error('Scheduler tick failed:', err));
      // A finished game's results leave the screens when their window ends: nothing is written, so say so
      if (gameResultsLeaving(gamesCheckedAt, now).length > 0) sync.changed();
      // Devices unseen for 400 days go; a parent PIN forgotten from the command line (forget-parent-pin) reaches the screens
      if (dropStaleDevices() > 0 || expireUnlocks() || parentPinMovedOutside()) sync.changed();
      gamesCheckedAt = now;
      backups?.tick?.(now);
      setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
    };
    setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
    console.log('Scheduler started');

    await server.listen({ port: 3000, host: '0.0.0.0' });
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

// The routes are importable (the tests call them with server.inject against their own data); only
// running this file (nodemon in dev, `node dist/backend/src/server.js` in the image) starts the server.
export { server, checkSchedules };

if (require.main === module) {
  // Graceful shutdown (SIGTERM from `docker stop`, SIGINT from Ctrl-C). Every
  // change is already committed; closing checkpoints the WAL into routine.db.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, async () => {
      console.log(`${signal}: stopping server...`);
      await server.close();
      store.close();
      process.exit(0);
    });
  }
  start();
}
