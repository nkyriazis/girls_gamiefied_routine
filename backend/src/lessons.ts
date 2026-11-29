import { Stats, chownSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'fs';
import path from 'path';
import { unzipSync } from 'fflate';
import type { ConfigUser } from '../../shared/types';
import {
  LESSON_FORMAT, Lesson, LessonRun, ScriptStepResult, LessonSummary, SHOW_ANSWER_AFTER, asExercise, checkOwn, lessonProblems, lessonSummary, nextAt, pathOf, rightAnswer
} from '../../shared/lessons';
import { migrateLesson } from '../../shared/lessonMigrations';
import { LESSONS_DIR } from './paths';
import { check, lessonSchema, summarize } from './schemas';
import { awardStars, checkExerciseAnswer, logAction, store, sync } from './db';
import { config } from './config';

// ============================================================================
// The lessons library (shared/lessons.ts). A lesson is a folder under LESSONS_DIR (on the data volume,
// in the daily backup): lesson.json and its images. The parents' page imports a package (a zip from
// tools/lessons); the kids open a lesson from their exercises. A lesson in an older format is taken
// forward (shared/lessonMigrations.ts) as it comes in: on import, and when a folder loads, which writes
// the folder forward once (the old lesson.json kept beside it). A kid's place in it is a row of
// lesson_runs, moved only here: each call names the script step it acts on (`at`, its index in the
// script), so a repeat from a second screen or a double tap is a no-op. A starred script step pays one star,
// the first time only.
// ============================================================================

export class LessonError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const FILE_NAME = /^((images|pages)\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)|audio\/[a-f0-9]{8,40}\.mp3)$/;

interface Entry { lesson: Lesson; summary: LessonSummary }
// Read when it is first needed (the first STATE, or a lesson's route), not when this module loads: db.ts
// imports it before its store exists, and a folder written forward is logged.
let library: Map<string, Entry> | null = null;
const entries = () => library ?? loadLibrary();

/** Read every lesson folder. A folder that doesn't read is left out, and said so in the log. */
export function loadLibrary(): Map<string, Entry> {
  const next = new Map<string, Entry>();
  if (existsSync(LESSONS_DIR)) {
    for (const name of readdirSync(LESSONS_DIR)) {
      const file = path.join(LESSONS_DIR, name, 'lesson.json');
      if (!existsSync(file)) continue;
      try {
        const text = readFileSync(file, 'utf-8');
        const { lesson, from } = migrateLesson(JSON.parse(text));
        const invalid = check(lessonSchema, lesson, 'invalid lesson');
        if (invalid) throw new Error(summarize(invalid.errors));
        const read = lesson as Lesson;
        const stat = statSync(file);
        if (from !== undefined) writeForward(file, text, read, from, stat);
        next.set(read.id, { lesson: read, summary: lessonSummary(read, stat.mtime.toISOString()) });
      } catch (err) {
        console.error(`Lesson ${name} is left out of the library: ${(err as Error).message}`);
      }
    }
  }
  library = next;
  return next;
}

/**
 * A folder whose lesson.json is in an older format, taken forward: lesson.json is written in LESSON_FORMAT and the
 * old text is kept beside it as lesson.json.pre-v<LESSON_FORMAT> (never overwritten), both with the old file's owner
 * and times (its time is when it was imported), so the next load reads it as it is and an older image can be given
 * the old text back. Logged once, as LESSON_MIGRATED. A folder that can't be written still plays, taken forward in
 * memory on every load.
 */
function writeForward(file: string, text: string, lesson: Lesson, from: number, stat: Stats): void {
  const kept = `${file}.pre-v${LESSON_FORMAT}`;
  const own = (f: string) => {
    try { chownSync(f, stat.uid, stat.gid); } catch { /* not ours to give: it stays the writer's */ }
    utimesSync(f, stat.atime, stat.mtime);
  };
  try {
    if (!existsSync(kept)) {
      writeFileSync(kept, text);
      own(kept);
    }
    const partial = `${file}.partial`;
    writeFileSync(partial, JSON.stringify(lesson, null, 2));
    own(partial);
    renameSync(partial, file);
    logAction('LESSON_MIGRATED', { id: lesson.id, from, to: LESSON_FORMAT, kept: path.basename(kept) });
  } catch (err) {
    console.error(`Lesson ${lesson.id} is format ${from}, read as ${LESSON_FORMAT} but not written forward: ${(err as Error).message}`);
  }
}

export function lessonSummaries(): LessonSummary[] {
  return [...entries().values()].map(e => e.summary)
    .sort((a, b) => a.subject.localeCompare(b.subject, 'el') || (Number(a.chapter) || 0) - (Number(b.chapter) || 0) || a.title.localeCompare(b.title, 'el'));
}

export function getLesson(id: string): Lesson {
  const entry = entries().get(id);
  if (!entry) throw new LessonError('Δεν υπάρχει αυτό το μάθημα.', 404);
  return entry.lesson;
}

/** An image of a lesson, as a path on disk (only the names the package may hold). */
export function lessonFile(id: string, file: string): string | null {
  if (!entries().has(id) || !FILE_NAME.test(file)) return null;
  const full = path.join(LESSONS_DIR, id, file);
  return existsSync(full) ? full : null;
}

/** Import a package: check it whole, then put it in place of any lesson with its id. */
export function importLesson(zip: Uint8Array): { lesson: LessonSummary; replaced: boolean } {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch {
    throw new LessonError('Αυτό δεν είναι πακέτο μαθήματος (δεν ανοίγει ως zip).');
  }
  const raw = files['lesson.json'];
  if (!raw) throw new LessonError('Το πακέτο δεν έχει lesson.json.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new LessonError('Το lesson.json του πακέτου δεν διαβάζεται.');
  }
  // A package made before a format change imports too, taken forward (and written in today's format)
  const { lesson: migrated, from } = migrateLesson(parsed);
  const invalid = check(lessonSchema, migrated, 'invalid lesson');
  if (invalid) throw new LessonError(`Το μάθημα δεν είναι σωστό: ${summarize(invalid.errors)}`);
  const lesson = migrated as Lesson;
  const images = Object.keys(files).filter(f => FILE_NAME.test(f));
  const problems = lessonProblems(lesson, new Set(images));
  if (problems.length) throw new LessonError(`Το μάθημα δεν παίζεται: ${problems.slice(0, 3).join('; ')}`);

  mkdirSync(LESSONS_DIR, { recursive: true });
  const target = path.join(LESSONS_DIR, lesson.id);
  const partial = path.join(LESSONS_DIR, `.partial-${lesson.id}`);
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(path.join(partial, 'images'), { recursive: true });
  mkdirSync(path.join(partial, 'audio'), { recursive: true });
  mkdirSync(path.join(partial, 'pages'), { recursive: true });
  writeFileSync(path.join(partial, 'lesson.json'), JSON.stringify(lesson, null, 2));
  for (const f of images) writeFileSync(path.join(partial, f), files[f]);
  const replaced = existsSync(target);
  if (replaced) rmSync(target, { recursive: true, force: true });
  renameSync(partial, target);
  loadLibrary();

  // A kid's place that no longer fits the new version starts over (her stars stay)
  for (const run of store.lessonRuns.all('lessonId = ?', lesson.id)) {
    if (run.at >= lesson.script.length) store.lessonRuns.put({ ...run, at: 0, mistakes: {}, updatedAt: new Date().toISOString() });
  }
  logAction('LESSON_IMPORTED', { id: lesson.id, title: lesson.title, pieces: lesson.pieces.length, images: images.length, replaced, ...(from === undefined ? {} : { from }) });
  sync.changed();
  return { lesson: entries().get(lesson.id)!.summary, replaced };
}

/** Take a lesson out of the library. The kids' places in it go too; the stars they earned stay. */
export function deleteLesson(id: string): void {
  getLesson(id);
  rmSync(path.join(LESSONS_DIR, id), { recursive: true, force: true });
  store.lessonRuns.deleteWhere('lessonId = ?', id);
  loadLibrary();
  logAction('LESSON_DELETED', { id });
  sync.changed();
}

export function lessonRuns(): LessonRun[] {
  const lessons = entries();
  return store.lessonRuns.all().filter(r => lessons.has(r.lessonId));
}

function kid(userId: string): ConfigUser {
  const user = config().users.find(u => u.id === userId);
  if (!user) throw new LessonError('Unknown kid');
  return user;
}

function runOf(userId: string, lessonId: string): LessonRun {
  const id = `${userId}:${lessonId}`;
  const run = store.lessonRuns.get(id);
  if (run) return run;
  const now = new Date().toISOString();
  return { id, userId, lessonId, at: 0, mistakes: {}, paid: [], startedAt: now, updatedAt: now, round: 1 };
}


/**
 * Play the script step `at` of her run: one with nothing to answer moves on; a choice records what she picked; a
 * question moves on when right, and a wrong try is counted, with the sentences to light, until SHOW_ANSWER_AFTER:
 * then the right answer comes back and she moves on anyway (feedback, not a wall; its star is still paid, for the
 * effort). A script step that isn't where she is changes nothing and says where she is. She goes along her own path
 * (`pathOf`: the script steps masked for the other path are passed over, never paid), so her place is always a
 * script step on it, even when a parent flipped her switch mid-lesson.
 */
export function playScriptStep(lessonId: string, userId: string, at: number, answer?: unknown): ScriptStepResult {
  const path = pathOf(kid(userId));
  const lesson = getLesson(lessonId);
  const script = lesson.script;
  return store.transaction(() => {
    const stored = runOf(userId, lessonId);
    const run = { ...stored, at: nextAt(lesson, stored.at, path) };
    if (at !== run.at || at >= script.length - 1) return { run, starsAwarded: 0 };
    const now = new Date().toISOString();
    const scriptStep = script[at];
    let choices = run.choices;
    let shown: unknown;
    let correct: boolean | undefined;
    if (scriptStep.do === 'choose') {
      const value = scriptStep.options.find(o => o.value === answer)?.value;
      if (!value) throw new LessonError('Unknown choice');
      choices = { ...run.choices, mode: value };
    }
    if (scriptStep.do === 'ask') {
      const q = scriptStep.question;
      correct = checkOwn(q, answer) ?? checkExerciseAnswer(asExercise(lesson, q, String(at))!, answer);
      if (!correct) {
        const tries = (run.mistakes[at] ?? 0) + 1;
        const mistakes: Record<string, number> = { ...run.mistakes, [at]: tries };
        logAction('LESSON_WRONG', { lessonId, userId, at, tries });
        if (tries < SHOW_ANSWER_AFTER) {
          const next = { ...run, mistakes, updatedAt: now };
          store.lessonRuns.put(next);
          return { run: next, correct: false, evidence: scriptStep.piece ? { piece: scriptStep.piece, sentences: q.type === 'find-sentence' ? [] : q.evidence ?? [] } : undefined, starsAwarded: 0 };
        }
        run.mistakes = mistakes;
        shown = rightAnswer(q);
      }
    }
    // Moving on: a script step marked with a star pays it, once ever
    const pays = 'star' in scriptStep && !!scriptStep.star && !run.paid.includes(at);
    const to = nextAt(lesson, at + 1, path);
    const next: LessonRun = {
      ...run, at: to, updatedAt: now, choices,
      paid: pays ? [...run.paid, at] : run.paid,
      ...(to === script.length - 1 ? { completedAt: run.completedAt ?? now } : {}),
    };
    store.lessonRuns.put(next);
    if (pays) awardStars(userId, 1);
    if (to === script.length - 1) logAction('LESSON_FINISHED', { lessonId, userId, path, round: run.round, mistakes: run.mistakes });
    return { run: next, correct, shown, starsAwarded: pays ? 1 : 0 };
  });
}

/**
 * A replay («Από την αρχή»), from the lesson's end only: a new time through. Her place is the start again, `round`
 * counts it, and the lesson is not finished (completedAt) until she reaches its end again, so her ✏️ card and the
 * parents' page show where she is. The stars she earned stay, and a starred script step never pays twice (`paid`).
 * Anywhere but the end it changes nothing and answers her run, as a script step that isn't hers does.
 */
export function replayLesson(lessonId: string, userId: string): LessonRun {
  const path = pathOf(kid(userId));
  const lesson = getLesson(lessonId);
  return store.transaction(() => {
    const stored = runOf(userId, lessonId);
    const run = { ...stored, at: nextAt(lesson, stored.at, path) };
    if (run.at < lesson.script.length - 1) return run;
    const next: LessonRun = { ...run, at: 0, mistakes: {}, round: run.round + 1, completedAt: undefined, updatedAt: new Date().toISOString() };
    store.lessonRuns.put(next);
    logAction('LESSON_REPLAYED', { lessonId, userId, round: next.round });
    return next;
  });
}
