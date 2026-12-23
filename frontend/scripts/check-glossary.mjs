// npm run check-glossary (in lint, #146): the code and the screens follow GLOSSARY.md, one term at a time.
// ENFORCED below lists the terms whose names are done; each slice of #146 adds its own, so a term's words
// can't come back once it is renamed. For each term:
//   - an English _Avoid_ word (read from its GLOSSARY.md entry: a word added there is checked here) is in no
//     identifier, class name, key or string of the code: frontend/src, shared, backend/src, backend/test,
//     the schemas and the example configs, and the stylesheets' selectors and custom properties (cut into
//     words: `bonusOpen`, `.bonus-fab`, `--bonus-glow`, 'home.bonus' all say bonus).
//     Comments aren't code. Migrations name the old words on purpose and are exempt (EXEMPT).
//   - a Greek _Avoid_ word («…») is in no string of the places where the term lives (`scope`: its screens,
//     the kids' and the parents', and the owl's lines), in any of its forms (`stem` in glossary.mjs).
//   - its own UI words (`owns`, each with the stem its forms start with, which its entry must name) are in no
//     string outside its scope: one word means one thing on every screen («Επιτυχία!» for a gift that went
//     through would read as an achievement, and so would «επιτυχώς»).
//   - an _Avoid_ item that is a use, not a word («chore (for both kinds)»), is checked the way `uses` says:
//     the names a word may still stand in (the rest mean the other use), and what no string may hold.
//     Strings are read wherever a screen's words are written: frontend/src, and shared and backend/src, whose
//     messages reach the parents' page as they come (configChecks.ts's and cron.ts's warnings, the refusals).
//     A use may be checked only in some places (`in` for the names, `stringsIn` for the strings, each a list
//     like `scope`), and a word may stand in a name right after another (`after`: Script step's `step` only as
//     in scriptStep, never bare). An item with `uses` is checked only that way, even one that is a word: Piece's
//     chunk only in the lesson files (a stream's chunk elsewhere is no piece), Replay's «🔁 Ξανά» by what is
//     written, the icon or «Ξανά» alone (the bare word «ξανά» is «Δοκίμασε ξανά»).
// A term's place (`scope`) is a whole file, or only some parts of one where the file holds other words too
// (`{ file, parts }`, each part a declaration, or a help anchor's tour step and the element placed with it): the
// home screen's 🌟 button and its step are the achievement's, the rest of the home screen and its tour are not.
// What no check can see is which noun a sentence gives an item: «Η δουλειά «X»» for an achievement reads as
// the chore's word. So whatever names a deeds[] item takes its noun from shared/deedKinds.ts, by its kind.
// A Greek word can't be checked everywhere when it is also another term's word («Έξτρα» is the extra
// problems'), which is why the Greek words are checked in the term's own files.
import fs from 'node:fs';
import path from 'node:path';
import { codeTexts, cssNames, formsIn, parseGlossary, parseSmallWords, smallWordIn, stemIn, nameSays } from './glossary.mjs';

// Paths are the repo's (frontend/src/…); in the dev container the frontend is /app and the repo's other
// folders are mounted beside it (docker-compose.dev.yml), so frontend/ is this script's parent wherever it runs
const FRONTEND = path.resolve(import.meta.dirname, '..');
const ROOT = path.resolve(FRONTEND, '..');
const abs = rel => (rel.startsWith('frontend/') ? path.join(FRONTEND, rel.slice('frontend/'.length)) : path.join(ROOT, rel));

// The lesson files (#146 slice 5): where a lesson's names are declared (the owl's tour steps in
// LessonPlayer.help.ts are no script steps, so it is not here), and where its words are written
const LESSON_NAMES = [
  'shared/lessons.ts', 'backend/src/lessons.ts', 'frontend/src/components/LessonPlayer.tsx', 'backend/lesson.schema.json',
  { file: 'backend/src/bodies.ts', parts: ['scriptStepBody'] }, 'backend/test/lessons.test.ts',
];
const GAME_NAMES = [
  'shared/types.ts', 'shared/groupGame.ts', 'backend/src/db.ts', 'backend/src/store.ts', 'backend/src/server.ts', 'backend/src/bodies.ts',
  'frontend/src/api.ts', 'frontend/src/context/GameProvider.tsx', 'frontend/src/components/Dashboard.tsx',
  'frontend/src/components/GroupGameScreen.tsx', 'frontend/src/components/GroupGameSetup.tsx', 'backend/test/groupGame.test.ts',
];
const LESSON_WORDS = [
  'shared/lessons.ts', 'backend/src/lessons.ts', 'frontend/src/components/LessonPlayer.tsx', 'frontend/src/components/LessonPlayer.help.ts',
  'frontend/src/components/parent/settings/LessonsEditor.tsx',
];

const ENFORCED = [
  {
    term: 'Achievement',
    // The kinds' words (KIND_NOUNS, KIND_WORDS), the deeds drawer and its owl, the 🌟 button and its home tour
    // step, the parents' deed card and deeds list. Only those parts of the home screen and the inbox, which hold
    // other words: «Επιτυχία!» on a gift card or anywhere else on the home screen is a slip.
    scope: [
      'shared/deedKinds.ts', 'frontend/src/components/deedKinds.ts', 'frontend/src/components/deedKinds.test.ts', 'frontend/src/components/DeedsDrawer.tsx', 'frontend/src/components/DeedsDrawer.help.ts',
      { file: 'frontend/src/components/Dashboard.tsx', parts: ['home.achievements'] },
      { file: 'frontend/src/components/Dashboard.help.ts', parts: ['home.achievements'] },
      { file: 'frontend/src/components/parent/today/InboxCard.tsx', parts: ['DeedCard'] },
      'frontend/src/components/parent/settings/DeedsEditor.tsx',
    ],
    owns: [{ word: 'επιτυχία', stem: 'επιτυχ' }, { word: 'πέτυχα', stem: 'πετυχ' }],
  },
  {
    term: 'Deed',
    // `chore` in the code is the household kind only (GLOSSARY.md, Chore); what both kinds share is a deed.
    // A name (identifier, key, class, custom property) with the word chore is one of the household kind's own,
    // listed in `names`: any other names both kinds, so say deed (or, if it is the 🧹 kind's own, list it).
    // A string holds none of the old names of both: the table, the routes, the events and log entries.
    scope: [],
    owns: [],
    uses: {
      'chore (for both kinds)': {
        word: 'chore',
        names: ['chore', 'CHORE', 'choresOpen', 'setChoresOpen', 'activeChoresCount', 'chores-fab', 'chores-fab-badge'],
        // the events and log entries, the table, the routes, a JSON path into data.json's list
        strings: [/\bCHORE_[A-Z]/, /\bchore_instances\b/, /\/api\/chores\b/, /^\/chores\//],
      },
    },
  },
  // The store (#146 slice 2). Purchase and Gift: their English _Avoid_ words (spending, redemption, transfer)
  // are checked in all the code, as every term's are; the rest below is where the Greek words live.
  { term: 'Purchase', scope: [], owns: [] },
  {
    term: 'Gift',
    // «δώρο» is the gift's: a reward called «δώρο» reads as stars given (GLOSSARY.md: Reward, _Avoid_ «δώρο»).
    // So the word lives only where a gift is: the gift form and the kid's history with their owl, the store's
    // two buttons and their bubbles, the inbox's gift card and its empty line, the parents' stars sheet and
    // history, and the server's refusals about a gift. The stem is given: stem() keeps «δώρο» whole.
    scope: [
      'frontend/src/components/store/GiftForm.tsx', 'frontend/src/components/store/GiftForm.help.ts',
      'frontend/src/components/store/KidHistory.tsx', 'frontend/src/components/store/KidHistory.help.ts',
      'frontend/src/components/store/kidHistory.ts',
      { file: 'frontend/src/components/store/StoreModal.tsx', parts: ['store.gift', 'store.history'] },
      { file: 'frontend/src/components/store/StoreModal.help.ts', parts: ['store.gift', 'store.history'] },
      { file: 'frontend/src/components/parent/today/InboxCard.tsx', parts: ['GiftCard'] },
      { file: 'frontend/src/components/deedKinds.ts', parts: ['INBOX_EMPTY'] },
      'frontend/src/components/parent/today/StarsSheet.tsx', 'frontend/src/components/parent/history/HistoryView.tsx',
      { file: 'backend/src/db.ts', parts: ['spendAvailable', 'resolveGift'] },
    ],
    owns: [{ word: 'δώρο', stem: 'δωρ' }],
  },
  {
    term: 'Reward',
    // The store's rewards, the parents' form for them and the warnings' noun for one
    scope: [
      'frontend/src/components/store/Rewards.tsx', { file: 'frontend/src/components/store/StoreModal.help.ts', parts: ['store.rewards'] },
      'frontend/src/components/parent/settings/RewardsEditor.tsx', { file: 'backend/src/configChecks.ts', parts: ['NOUN'] },
    ],
    owns: [],
    avoidStems: { 'δώρο': 'δωρ' },
  },
  {
    term: "Kid's history",
    // A kid's own screen and its popups, with their owl
    scope: [
      'frontend/src/components/store/StoreModal.tsx', 'frontend/src/components/store/StoreModal.help.ts',
      'frontend/src/components/store/KidHistory.tsx', 'frontend/src/components/store/KidHistory.help.ts',
      'frontend/src/components/store/kidHistory.ts',
      'frontend/src/components/store/KidLessons.tsx', 'frontend/src/components/store/KidLessons.help.ts',
    ],
    owns: [],
  },
  // Routines and alarms (#146 slice 3). Routine run (execution) and Kid's routine (routine assignment, a phrase
  // found word by word: routineAssignments, routine_assignment) are checked in all the code, as every term's
  // English words are. What no check can see: a bare `assignment` meaning a kid's routine (the exercises' own
  // ExerciseAssignment says it rightly), which the review reads for.
  { term: 'Routine run', scope: [], owns: [] },
  {
    term: "Kid's routine",
    // «ανάθεση»: the parents' warnings (configChecks.ts, every message names a list by NOUN) and the forms that
    // edit a routine's kids, schedules and «Ξεκίνα τώρα»
    scope: [
      'backend/src/configChecks.ts', 'frontend/src/components/parent/settings/RoutinesEditor.tsx',
      'frontend/src/components/parent/settings/routines.ts', 'frontend/src/components/parent/settings/SchedulesEditor.tsx',
      'frontend/src/components/parent/settings/StartNow.tsx', 'frontend/src/components/parent/settings/model.ts',
    ],
    owns: [],
  },
  {
    term: 'Task',
    // «δουλειά» is the chore's (Chore owns it, below): never a routine's task. Where a task is named: the
    // routine card and the routine tour's steps, the parents' routine and task forms, the warnings' noun for one
    scope: [
      'frontend/src/components/InlineRoutinePlayer.tsx',
      { file: 'frontend/src/components/Dashboard.help.ts', parts: ['routine.timeline', 'routine.task', 'routine.done', 'routine.exit'] },
      'frontend/src/components/parent/settings/RoutinesEditor.tsx', 'frontend/src/components/parent/settings/TasksEditor.tsx',
      'frontend/src/components/parent/settings/routines.ts', { file: 'backend/src/configChecks.ts', parts: ['NOUN'] },
    ],
    owns: [],
  },
  {
    term: 'Chore',
    // «δουλειά» lives only where a chore is: the kinds' words, the deeds drawer and its owl, the 🧹 button and
    // its home tour step, the parents' deed card and deeds list, a deed's missing kids (model.ts by its kind),
    // and Προχωρημένα's state message, which names what changes the state
    scope: [
      'shared/deedKinds.ts', 'frontend/src/components/deedKinds.ts', 'frontend/src/components/deedKinds.test.ts',
      'frontend/src/components/DeedsDrawer.tsx', 'frontend/src/components/DeedsDrawer.help.ts',
      { file: 'frontend/src/components/Dashboard.tsx', parts: ['home.chores'] },
      { file: 'frontend/src/components/Dashboard.help.ts', parts: ['home.chores'] },
      { file: 'frontend/src/components/parent/today/InboxCard.tsx', parts: ['DeedCard'] },
      'frontend/src/components/parent/settings/DeedsEditor.tsx', 'frontend/src/components/parent/settings/model.test.ts',
      { file: 'frontend/src/components/parent/advanced/AdvancedView.tsx', parts: ['STALE_STATE'] },
    ],
    owns: [{ word: 'δουλειά', stem: 'δουλει' }],
  },
  {
    term: 'Close (a routine)',
    // «Τέλος» for closing a routine: the routine card, the kids' lane a parent's close leaves (the home screen
    // has no other «Τέλος»), Σήμερα's button, and the warning about a cycle after a routine. The group game's
    // «Τέλος» (GroupGameScreen) and a lesson's «Τέλος μαθήματος!» are other screens.
    scope: [
      'frontend/src/components/InlineRoutinePlayer.tsx', 'frontend/src/components/Dashboard.tsx',
      'frontend/src/components/parent/today/KidCard.tsx', { file: 'backend/src/configChecks.ts', parts: ['flowCycles'] },
    ],
    owns: [],
  },
  {
    term: 'Alarm',
    // «Ειδοποίηση» where an alarm is: its card, the owl's alarm step, the warning about an «alarm» id, and the
    // uploads' hint for its sound, and the devices' hint before the first PIN (#181). It owns «ξυπνητήρι», so the word means only the alarm.
    scope: [
      'frontend/src/components/GlobalAlarm.tsx', { file: 'frontend/src/components/Dashboard.help.ts', parts: ['alarm.dismiss'] },
      { file: 'backend/src/configChecks.ts', parts: ['reservedIds'] }, 'frontend/src/components/parent/advanced/UploadsPanel.tsx',
      'frontend/src/components/parent/settings/DevicesEditor.tsx',
    ],
    owns: [{ word: 'ξυπνητήρι', stem: 'ξυπνητηρ' }],
  },
  {
    term: 'Daily set',
    // Where her exercises are listed: her own screen's ✏️ column and the exercises drawer, with their owl
    scope: [
      'frontend/src/components/store/StoreModal.tsx', 'frontend/src/components/store/StoreModal.help.ts',
      'frontend/src/components/ExercisesDrawer.tsx', 'frontend/src/components/ExercisesDrawer.help.ts',
      'frontend/src/components/UserExercises.tsx',
    ],
    owns: [],
  },
  // The group game (#146 slice 4). Its English words (exercise session, school exercises, and `session` bare: the
  // code's session, sessionId, currentSession said the old name) are checked in all the code, as every term's are.
  // `session` is checked where the group game lives: elsewhere the word is the browser's (sessionStorage, #147's
  // per-tab memory), which is no group game
  { term: 'Group game', scope: [], owns: [], uses: { session: { word: 'session', in: GAME_NAMES, strings: [] } } },
  {
    term: 'Category',
    // «μάθημα» is the lesson's word: never a category's. Where categories are named: the game's setup and screen
    // with their owl, the home screen's 📚 button and its tour step, and the server's refusal to start a game.
    // «μάθημα»'s stem would also take «Μαθηματικά», a category's own label, so it is given with that exception.
    // It owns «κατηγορία», so the word means only this.
    scope: [
      'frontend/src/components/GroupGameSetup.tsx', 'frontend/src/components/GroupGameSetup.help.ts',
      'frontend/src/components/GroupGameScreen.tsx', 'frontend/src/components/GroupGameScreen.help.ts',
      { file: 'frontend/src/components/Dashboard.tsx', parts: ['home.game'] },
      { file: 'frontend/src/components/Dashboard.help.ts', parts: ['home.game'] },
      { file: 'backend/src/db.ts', parts: ['startGroupGame', 'answerGroupGame'] },
    ],
    owns: [{ word: 'κατηγορία', stem: 'κατηγορ' }],
    avoidStems: { 'μάθημα': { stem: 'μαθημ', except: 'μαθηματικ' } },
  },
  // Lessons (#146 slice 5). The lesson files (LESSON_FILES, below): where a lesson's names are declared and its
  // words written. Lesson's package and Piece's chunk are checked in their names only (the zip is a package:
  // the import's strings may say so, and a stream's chunk elsewhere is no piece).
  { term: 'Lesson', scope: [], owns: [], uses: { 'package (that is how it travels)': { word: 'package', in: LESSON_NAMES, strings: [] } } },
  { term: 'Piece', scope: [], owns: [], uses: { chunk: { word: 'chunk', in: LESSON_NAMES, strings: [] } } },
  {
    term: 'Script step',
    // A name with the word step says script step there (ScriptStep, playScriptStep, scriptSteps): a lesson's
    // place is `at`, its index. The owl's tour steps (LessonPlayer.help.ts) are not in LESSON_NAMES. No string
    // anywhere holds the old routes or the old log entry, so an old caller can't be written again.
    scope: [], owns: [],
    uses: {
      'step (bare)': {
        word: 'step', after: 'script', in: LESSON_NAMES,
        strings: [/\/api\/lessons\/[^/]+\/(step|restart)\b/, /^\/(step|restart)$/, /\bLESSON_RESTARTED\b/],
      },
    },
  },
  // Path: no word to avoid; its names (LessonPath, pathOf) and UI words are the parents' «Με βοήθεια για ΔΕΠΥ».
  { term: 'Path', scope: [], owns: [] },
  // Recall section: review in all the code (lesson.schema.json too), «Επανάληψη» where a lesson's words are
  { term: 'Recall section', scope: LESSON_WORDS, owns: [] },
  {
    term: 'Replay',
    // «🔁 Ξανά» is the retry's card: in the lesson files no string holds 🔁 or is «Ξανά» alone
    scope: LESSON_WORDS, owns: [],
    uses: { '🔁 Ξανά': { strings: [/🔁/u, /^\s*Ξανά\s*$/u], stringsIn: LESSON_WORDS } },
  },
  {
    term: 'Revision item',
    // «Επανάληψη» is the revision item's card and its owl bubble, and nothing else's on any screen
    scope: ['frontend/src/components/UserExercises.tsx', 'frontend/src/components/ExercisesDrawer.help.ts'],
    owns: [{ word: 'επανάληψη', stem: 'επαναληψ' }],
  },
];

// The small words (#146 slice 6): GLOSSARY.md's table «Words on the kids' screens». Every item of its Avoid column
// (a row added there is checked here) is in no string a screen shows (STRINGS), the kids', the parents' or the
// owl's, in any of its forms; except where SMALL_AVOID_IN gives an item its own places, because the word is right
// elsewhere: «εικονίδιο» is a reward's or a task's icon, only a kid's picture is her «φατσούλα»; «Τέλος» and
// «Κλείσιμο» are avoided only on Σήμερα's button that closes a kid's routine (the group game ends on «Τέλος», the
// ✕'s word is «Κλείσιμο»). The Parent's «γονέας» (its _Avoid_) is checked the same way, by the stem of its own
// forms (γονέας, γονέα): «γονείς» is γονιός's plural too.
const KID_PICTURE = [
  'frontend/src/components/parent/settings/KidsEditor.tsx', { file: 'frontend/src/components/Dashboard.help.ts', parts: ['home.kid'] },
];
const CLOSE_ROUTINE = ['frontend/src/components/parent/today/KidCard.tsx'];
const SMALL_AVOID_IN = { 'εικονίδιο': KID_PICTURE, 'Τέλος': CLOSE_ROUTINE, 'Κλείσιμο': CLOSE_ROUTINE };
const SMALL_TERMS = { Parent: { 'γονέας': 'γονεα' } };
// What the Say column asks for, where a string could say it otherwise: a string that starts like the word is
// the word itself (no «Έλεγχος Σειράς», no «Για σήμερα φτάνει! Αύριο κι άλλα.»), and «Αφαίρεση» on the parents'
// page is the stars' (StarsSheet), never a delete. The owl may name the button in a sentence or a title
// («πάτα Έλεγχος»), so its tour files (*.help.ts) are left out of the first rule.
const SMALL_SAY = [
  { say: 'Έλεγχος ✓', starts: /^Έλεγχος(?![\p{L}])/u, notIn: /\.help\.ts$/ },
  { say: 'Για σήμερα φτάνει! 🎉', starts: /^Για σήμερα φτάνει/u },
  { say: 'Αφαίρεση', only: /^frontend\/src\/components\/parent\//, allowed: ['frontend/src/components/parent/today/StarsSheet.tsx'] },
];

// Where the code is, and what may name the old words: the migrations that rename them
const CODE = ['frontend/src', 'shared', 'backend/src', 'backend/test'];
const DATA = ['backend/data.schema.json', 'backend/exercises.schema.json', 'backend/state.schema.json', 'backend/data.example.json', 'backend/exercises.example.json',
  'backend/lesson.schema.json'];
const EXEMPT = [
  /^backend\/src\/configMigrations\.ts$/, /^backend\/test\/dataMigrations\.test\.ts$/, /^backend\/test\/fixtures\//,
  /^backend\/src\/stateMigrations\.ts$/, /^shared\/lessonMigrations\.ts$/,
  /^backend\/src\/migrate\.ts$/, // the legacy state.json import
  /^frontend\/src\/glossary\.test\.ts$/, // this check's own test, which plants the words
];
// A declaration (a variable or a function) that holds the old names on purpose: a migration, or a test's old data
const EXEMPT_NODES = {
  'backend/src/store.ts': ['MIGRATIONS'],
  'backend/test/store.test.ts': ['beforeDeeds', 'OLD_DEEDS', 'beforeStore', 'OLD_STORE', 'beforeRuns', 'OLD_RUNS', 'OLD_FLOW_RUN',
    'beforeGames', 'OLD_GAMES', 'beforeLessons', 'OLD_LESSONS'],
  'backend/test/lessons.test.ts': ['OLD_LESSON_ROUTES', 'FORMAT_2', 'FORMAT_2_KEY'],
  'backend/test/migrate.test.ts': ['legacyState', 'legacyRecords', 'logLines', 'legacyGames'],
  'backend/test/stateSave.test.ts': ['beforeDeeds', 'beforeStore', 'beforeRoutines', 'beforeGames'],
  'backend/test/bodies.test.ts': ['OLD_STORE_ROUTES', 'OLD_RUN_ROUTES', 'OLD_GAME_ROUTES'],
};
// Where the kids' and parents' strings are written: the frontend's, and the server's that the parents' page shows
const STRINGS = ['frontend/src', 'shared', 'backend/src'];

const glossaryFile = path.join(ROOT, 'GLOSSARY.md');
// A list of places (a whole file, or { file, parts }) as a map: file → its parts, or null for the whole file
const placesOf = list => new Map(list.map(p => (typeof p === 'string' ? [p, null] : [p.file, p.parts])));
// Whether a text (in `rel`, inside `part`) is in a map of places; no map: everywhere
const inPlaces = (places, rel, part) => {
  if (!places) return true;
  const parts = places.get(rel);
  return parts === null || (parts !== undefined && part !== undefined && parts.includes(part));
};
for (const p of [glossaryFile, ...CODE.map(abs)]) {
  if (!fs.existsSync(p)) {
    console.error(`check-glossary: ${p} is not here. In the dev stack, recreate the frontend container so it mounts it ` +
      '(docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d frontend).');
    process.exit(1);
  }
}
const glossaryText = fs.readFileSync(glossaryFile, 'utf8');
const glossary = parseGlossary(glossaryText);

const problems = [];
// The small words: each Avoid item with the places it is checked in (null: every string a screen shows)
const smallRows = parseSmallWords(glossaryText);
if (!smallRows.length) problems.push("GLOSSARY.md has no table «Words on the kids' screens»: check-glossary reads its small words there");
const smallAvoid = smallRows.flatMap(r => r.avoid.map(word => ({ word, meaning: r.meaning, places: SMALL_AVOID_IN[word] ? placesOf(SMALL_AVOID_IN[word]) : null })));
for (const [term, words] of Object.entries(SMALL_TERMS)) {
  for (const [word, given] of Object.entries(words)) {
    if (!glossary.get(term)?.avoid.some(a => a.greek && a.word === word)) problems.push(`${term}: «${word}» is not one of its _Avoid_ words, which SMALL_TERMS checks`);
    else smallAvoid.push({ word, given, meaning: term, places: null });
  }
}
for (const word of Object.keys(SMALL_AVOID_IN)) if (!smallAvoid.some(a => a.word === word)) problems.push(`SMALL_AVOID_IN names «${word}», which is no Avoid item of the small words`);
for (const { say } of SMALL_SAY) if (!smallRows.some(r => r.say.includes(say))) problems.push(`SMALL_SAY names «${say}», which no row of the small words says`);
for (const a of smallAvoid) for (const f of a.places ? a.places.keys() : []) if (!fs.existsSync(abs(f))) problems.push(`small words: ${f} is in «${a.word}»'s places but not here`);
const rules = ENFORCED.map(rule => {
  const entry = glossary.get(rule.term);
  if (!entry) {
    problems.push(`GLOSSARY.md has no term ${rule.term}: ENFORCED names it`);
    return null;
  }
  for (const a of entry.avoid.filter(a => !a.checkable && !rule.uses?.[a.word])) problems.push(`${rule.term}: say how to check «${a.word}» (it is not a word: give it \`uses\`)`);
  for (const use of Object.keys(rule.uses ?? {})) if (!entry.avoid.some(a => a.word === use)) problems.push(`${rule.term}: \`uses\` names «${use}», which is not one of its _Avoid_ items`);
  for (const [word, given] of Object.entries(rule.avoidStems ?? {})) {
    // A stem, or { stem, except } (glossary.mjs, formsIn)
    const s = typeof given === 'string' ? given : given.stem;
    if (!entry.avoid.some(a => a.greek && a.word === word)) problems.push(`${rule.term}: «${word}» is not one of its _Avoid_ words, which ENFORCED gives a stem`);
    if (!stemIn(word, s).length) problems.push(`${rule.term}: «${word}» doesn't start with its stem «${s}»`);
    if (typeof given !== 'string' && !formsIn(word, word, given).length) problems.push(`${rule.term}: «${word}» is excepted from its own stem («${given.except}»)`);
  }
  for (const w of rule.owns) {
    if (!formsIn(entry.text, w.word).length) problems.push(`${rule.term}: its entry doesn't name «${w.word}», which ENFORCED says it owns`);
    if (!stemIn(w.word, w.stem).length) problems.push(`${rule.term}: «${w.word}» doesn't start with its stem «${w.stem}»`);
  }
  const scope = placesOf(rule.scope);
  const uses = Object.fromEntries(Object.entries(rule.uses ?? {}).map(([use, u]) => [use, {
    ...u, in: u.in && placesOf(u.in), stringsIn: u.stringsIn && placesOf(u.stringsIn),
  }]));
  const places = [scope, ...Object.values(uses).flatMap(u => [u.in, u.stringsIn].filter(Boolean))];
  for (const f of new Set(places.flatMap(m => [...m.keys()]))) if (!fs.existsSync(abs(f))) problems.push(`${rule.term}: ${f} is in its scope but not here`);
  return {
    ...rule,
    scope, // file → its parts, or null for the whole file
    uses,
    places, // every map of places it names, for the parts a file is cut into
    // An item with `uses` is checked only the way its use says
    english: entry.avoid.filter(a => a.checkable && !a.greek && !rule.uses?.[a.word]).map(a => a.word),
    greek: entry.avoid.filter(a => a.checkable && a.greek && !rule.uses?.[a.word]).map(a => a.word),
  };
}).filter(Boolean);

const files = [];
function walk(rel) {
  if (fs.statSync(abs(rel)).isDirectory()) {
    for (const e of fs.readdirSync(abs(rel))) if (e !== 'node_modules') walk(path.posix.join(rel, e));
  } else if (/\.(tsx?|json|css)$/.test(rel)) files.push(rel);
}
CODE.forEach(walk);
files.push(...DATA.filter(f => fs.existsSync(abs(f))));
// The owl's recorded lines are keyed by their text: what a bubble says is checked where it is written
const SKIP = [/^frontend\/src\/help\/voice\//];

let texts = 0;
// The parts of a file some term's scope names, and those seen in it (a part gone from the file is a problem)
const partsIn = rel => [...new Set([...rules.flatMap(r => r.places), ...smallAvoid.map(a => a.places).filter(Boolean)].flatMap(m => m.get(rel) ?? []))];
// Each text: where it is, what it is (an identifier, a key or a string), its text, and the part it is in
function* textsOf(rel) {
  const src = fs.readFileSync(abs(rel), 'utf8');
  if (rel.endsWith('.css')) {
    yield* cssNames(src);
    return;
  }
  if (rel.endsWith('.json')) {
    const visit = function* (v, where) {
      if (typeof v === 'string') yield { line: where, kind: 'string', text: v };
      else if (Array.isArray(v)) for (const [i, x] of v.entries()) yield* visit(x, `${where}/${i}`);
      else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          yield { line: `${where}/${k}`, kind: 'key', text: k };
          yield* visit(x, `${where}/${k}`);
        }
      }
    };
    yield* visit(JSON.parse(src), '');
    return;
  }
  const parts = partsIn(rel);
  const { texts: out, found } = codeTexts(src, rel, { skip: EXEMPT_NODES[rel] ?? [], parts });
  for (const p of parts.filter(p => !found.includes(p))) problems.push(`${rel}: no «${p}» here, which a term's scope names as a part (check-glossary.mjs)`);
  yield* out;
}

// The names a text gives, where a use's word is looked for: an identifier, key or custom property is one; a
// selector gives its classes and ids; a string that is a stylesheet (a component's <style>) gives its own.
function namesOf(kind, text) {
  if (kind === 'identifier' || kind === 'key' || kind === 'property') return [text];
  if (kind === 'selector') return (text.match(/[.#][A-Za-z_-][\w-]*/g) ?? []).map(n => n.slice(1));
  return /\{[^}]*\}/.test(text) ? cssNames(text).flatMap(n => namesOf(n.kind, n.text)) : [];
}

for (const rel of files) {
  if (EXEMPT.some(e => e.test(rel)) || SKIP.some(s => s.test(rel))) continue;
  const onScreen = STRINGS.some(d => rel.startsWith(`${d}/`));
  for (const { line, kind, text, part } of textsOf(rel)) {
    texts++;
    if (kind === 'string' && onScreen) {
      for (const a of smallAvoid) {
        if (!inPlaces(a.places, rel, part)) continue;
        for (const w of smallWordIn(text, a.word, a.given)) problems.push(`${rel}:${line} «${text.trim().slice(0, 60)}» says «${w}»: small words (${a.meaning}), _Avoid_ «${a.word}»`);
      }
      const t = text.trim();
      for (const r of SMALL_SAY) {
        if (r.starts && !(r.notIn?.test(rel)) && r.starts.test(t) && t !== r.say) problems.push(`${rel}:${line} «${t.slice(0, 60)}»: small words, say «${r.say}» as it is`);
        if (r.only?.test(rel) && !r.allowed.includes(rel) && formsIn(t, r.say).length) problems.push(`${rel}:${line} «${t.slice(0, 60)}» says «${r.say}», which is only for stars: say «Διαγραφή»`);
      }
    }
    for (const rule of rules) {
      const parts = rule.scope.get(rel);
      const inScope = parts === null || (parts !== undefined && part !== undefined && parts.includes(part));
      for (const word of rule.english) {
        for (const w of formsIn(text, word)) problems.push(`${rel}:${line} ${kind} «${text.trim().slice(0, 60)}» says «${w}»: ${rule.term}, _Avoid_ ${word}`);
      }
      for (const [use, u] of Object.entries(rule.uses)) {
        if (u.word && inPlaces(u.in, rel, part)) {
          for (const name of namesOf(kind, text)) {
            if (nameSays(u, name)) {
              problems.push(`${rel}:${line} ${kind} name «${name}» says ${u.word}: ${rule.term}, _Avoid_ ${use} (${u.after ? `say ${u.after} ${u.word}` : 'the names it may stand in are listed in check-glossary.mjs'})`);
            }
          }
        }
        if (kind !== 'string' || !inPlaces(u.stringsIn, rel, part)) continue;
        for (const re of u.strings) {
          if (re.test(text)) problems.push(`${rel}:${line} «${text.trim().slice(0, 60)}» says «${text.match(re)[0]}»: ${rule.term}, _Avoid_ ${use}`);
        }
      }
      if (kind !== 'string' || !onScreen) continue;
      if (inScope) {
        for (const word of rule.greek) {
          for (const w of formsIn(text, word, rule.avoidStems?.[word])) problems.push(`${rel}:${line} «${text.trim().slice(0, 60)}» says «${w}»: ${rule.term}, _Avoid_ «${word}»`);
        }
      } else {
        for (const { stem } of rule.owns) {
          for (const w of stemIn(text, stem)) problems.push(`${rel}:${line} «${text.trim().slice(0, 60)}» says «${w}», ${rule.term}'s word: only on its screens (${rule.term} in check-glossary.mjs), or another word`);
        }
      }
    }
  }
}

if (problems.length) {
  console.error(`check-glossary: ${problems.length} problem(s)\n  ` + problems.join('\n  '));
  process.exit(1);
}
const enforced = rules.map(r => `${r.term} (${[...r.english, ...r.greek.map(w => `«${w}»`), ...Object.keys(r.uses ?? {})].join(', ')})`).join('; ');
console.log(`check-glossary: ${texts} names and texts in ${files.length} files follow the glossary: ${enforced}; small words (${smallAvoid.map(a => `«${a.word}»`).join(', ')})`);
