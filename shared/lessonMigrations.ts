// A lesson.json's format (LESSON_FORMAT in shared/lessons.ts) moves forward here, one format at a time. A lesson in
// an older format is read through migrateLesson wherever one comes in, and nowhere else: the server's library when it
// loads a folder (which it then writes forward, the old text kept beside it) and when it imports a package, and
// tools/lessons/compile.mjs on every build (which writes the source forward too). A format that isn't here (newer, or
// none) is left as it is, for the schema to refuse. Plain TypeScript, no runtime imports: compile.mjs loads it as is.

type Json = Record<string, unknown>;

/** Each takes a lesson from format `n` to `n + 1`. */
const FORWARD: Record<number, (lesson: Json) => Json> = {
  // 2 → 3 (#146): the questions across pieces at a lesson's end are its recall section (GLOSSARY.md: Recall
  // section, «Θυμάσαι;»), so an ask marks one with `recall` where it said `review`
  2: lesson => ({
    ...lesson,
    format: 3,
    script: Array.isArray(lesson.script) ? lesson.script.map(s => {
      if (!s || typeof s !== 'object' || !('review' in s)) return s;
      // in its place among the keys, so a source written forward differs only there
      return Object.fromEntries(Object.entries(s as Json).map(([k, v]) => [k === 'review' ? 'recall' : k, v]));
    }) : lesson.script,
  }),
};

/** The format a lesson ends at when it is taken forward (the last migration's): LESSON_FORMAT, which a test holds. */
export const MIGRATED_FORMAT = Math.max(...Object.keys(FORWARD).map(Number)) + 1;

/**
 * `raw` taken forward to MIGRATED_FORMAT, a new object (`raw` is not changed). `from` is the format it had, when it
 * was taken forward; absent when it was already there, or in no format this knows.
 */
export function migrateLesson(raw: unknown): { lesson: unknown; from?: number } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { lesson: raw };
  const from = (raw as Json).format;
  if (typeof from !== 'number' || !FORWARD[from]) return { lesson: raw };
  let lesson = raw as Json;
  for (let n = from; FORWARD[n]; n++) lesson = FORWARD[n](lesson);
  return { lesson, from };
}
