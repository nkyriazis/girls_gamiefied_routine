import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-expect-error: a plain .mjs script, without types
import { codeTexts, cssNames, formsIn, parseGlossary, parseSmallWords, smallWordIn, stem, stemIn, nameSays, words } from '../scripts/glossary.mjs';

// check-glossary (#146) reads GLOSSARY.md and cuts the code into words: what it reads, and how.

test('the glossary is read term by term, with its _Avoid_ words', () => {
  const terms = parseGlossary(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  const achievement = terms.get('Achievement');
  assert.deepEqual(achievement.avoid.map((a: { word: string }) => a.word), ['bonus', 'Έξτρα', 'δραστηριότητα']);
  assert.ok(achievement.avoid.every((a: { checkable: boolean }) => a.checkable));
  assert.deepEqual(terms.get('Kid').avoid.map((a: { word: string }) => a.word), ['user', 'child', 'player']);
  // A use, not a word: check-glossary checks it the way its rule's `uses` says
  assert.deepEqual(terms.get('Deed').avoid, [{ word: 'chore (for both kinds)', greek: false, checkable: false }]);
  // A use, not a word: not checkable by word
  assert.deepEqual(terms.get('Problem step').avoid, [{ word: 'step (bare)', greek: false, checkable: false }]);
  assert.match(terms.get('Owner').text, /^the parent who also makes content/);
});

test('a name is cut into its words, folded', () => {
  assert.deepEqual(words('achievementsOpen'), ['achievements', 'open']);
  assert.deepEqual(words('.bonus-fab'), ['bonus', 'fab']);
  assert.deepEqual(words('home.bonus'), ['home', 'bonus']);
  assert.deepEqual(words('DeedKind'), ['deed', 'kind']);
  assert.deepEqual(words('HTMLElement'), ['html', 'element']);
  assert.deepEqual(words('routine_runs'), ['routine', 'runs']);
  assert.deepEqual(words('🌟 Έξτρα δραστηριότητες'), ['εξτρα', 'δραστηριοτητες']);
});

test('a word is found in its other forms, and not inside another word', () => {
  assert.equal(stem('δραστηριότητα'), 'δραστηριοτητ');
  assert.equal(stem('bonus'), 'bonus');
  assert.deepEqual(formsIn('Νέες δραστηριότητες!', 'δραστηριότητα'), ['δραστηριοτητες']);
  assert.deepEqual(formsIn('bonusOpen', 'bonus'), ['bonus']);
  assert.deepEqual(formsIn('Επιτυχίες', 'επιτυχία'), ['επιτυχιες']);
  assert.deepEqual(formsIn('Το ανέβασμα απέτυχε', 'πέτυχα'), [], 'failed is not achieved');
  assert.deepEqual(formsIn('ebonus', 'bonus'), []);
});

test('an _Avoid_ word may be given its stem: «δώρο» keeps its ending, so «δωρ» finds «Δώρα» too', () => {
  assert.equal(stem('δώρο'), 'δωρο', 'a 3-letter stem is too short to cut to');
  assert.deepEqual(formsIn('Δώρα', 'δώρο'), [], 'what the cut stem alone misses');
  assert.deepEqual(formsIn('Δώρα · Νέο δώρο', 'δώρο', 'δωρ'), ['δωρα', 'δωρο']);
  assert.deepEqual(formsIn('Εξαργυρώσεις', 'Εξαργύρωση'), ['εξαργυρωσεις']);
});

test('an _Avoid_ phrase is found word by word in a row, in any of its forms', () => {
  assert.deepEqual(formsIn('Κέρδισε αστέρια', 'Κέρδισε αστέρια'), ['κερδισε αστερια']);
  assert.deepEqual(formsIn('✏️ Κερδίστε 3 αστέρια!', 'Κέρδισε αστέρια'), ['κερδιστε αστερια']);
  assert.deepEqual(formsIn('Κέρδισε ένα αστέρι', 'Κέρδισε αστέρια'), [], 'not in a row');
  assert.deepEqual(formsIn('Τα αστέρια σου', 'Κέρδισε αστέρια'), [], 'one word of it alone');
  // The glossary reads it as one Greek item
  const terms = parseGlossary(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  assert.deepEqual(terms.get('Daily set').avoid, [{ word: 'Κέρδισε αστέρια', greek: true, checkable: true }]);
});

test('a term owns its words by an explicit stem: every form of «επιτυχία» is the achievement\'s, «απέτυχε» is not', () => {
  for (const w of ['επιτυχώς', 'Επιτυχής', 'επιτυχημένα', 'Επιτυχία!', 'επιτυχίες']) assert.deepEqual(stemIn(w, 'επιτυχ').length, 1, w);
  assert.deepEqual(stemIn('Το πέτυχα! Το πέτυχες!', 'πετυχ'), ['πετυχα', 'πετυχες']);
  assert.deepEqual(stemIn('Το ανέβασμα απέτυχε', 'πετυχ'), [], 'failed is not achieved');
  // The cut stem alone missed them: «επιτυχία» → επιτυχι, which «επιτυχώς» doesn't start with
  assert.deepEqual(formsIn('επιτυχώς', 'επιτυχία'), []);
});

test('a stylesheet gives its selectors and custom properties, not its comments or values', () => {
  const css = `/* .bonus-old was here */
.bonus-fab:hover, .dock > .x { --bonus-glow: 1px; color: var(--accent); }
@media (max-width: 600px) { .chore-card { padding: 0 } }`;
  assert.deepEqual(cssNames(css), [
    { kind: 'selector', text: '.bonus-fab:hover, .dock > .x', line: 2 },
    { kind: 'property', text: '--bonus-glow', line: 2 },
    { kind: 'property', text: '--accent', line: 2 },
    { kind: 'selector', text: '@media (max-width: 600px)', line: 3 },
    { kind: 'selector', text: '.chore-card', line: 3 },
  ]);
});

test('a term may live in parts of a file: a declaration, or a help anchor\'s step and the element placed with it', () => {
  // The home screen holds the 🌟 button and its tour step, and other words: only those two are the achievement's
  const src = `
const steps = [
  { el: 'home.chores', title: 'Επιτυχία!' },
  { el: 'home.achievements', title: 'Επιτυχίες', text: 'Πατάς «Το πέτυχα!»' },
];
function Home() {
  return <div>
    <button {...help('home.achievements')} aria-label="Επιτυχίες">🌟<span>{n}</span></button>
    <p>Αποθηκεύτηκε επιτυχώς</p>
  </div>;
}
const KIND_WORDS = { achievement: { one: 'Επιτυχία' } };
const OLD = { kind: 'bonus' };
`;
  const { texts, found } = codeTexts(src, 'Home.tsx', { skip: ['OLD'], parts: ['home.achievements', 'KIND_WORDS', 'gone'] });
  const partOf = (text: string) => texts.find((t: { text: string }) => t.text === text)?.part;
  assert.equal(partOf('Επιτυχίες'), 'home.achievements');
  assert.equal(partOf('Πατάς «Το πέτυχα!»'), 'home.achievements');
  assert.equal(partOf('Επιτυχία'), 'KIND_WORDS');
  assert.equal(partOf('Επιτυχία!'), undefined, 'another step of the same tour is not the part');
  assert.equal(partOf('Αποθηκεύτηκε επιτυχώς'), undefined, 'the rest of the screen is not the part');
  // The element placed with the anchor, children and attributes too
  assert.ok(texts.some((t: { text: string; part?: string }) => t.text === '🌟' && t.part === 'home.achievements'));
  assert.equal(texts.filter((t: { text: string; part?: string }) => t.text === 'Επιτυχίες' && t.part === 'home.achievements').length, 2);
  assert.ok(!texts.some((t: { text: string }) => t.text === 'bonus'), 'a skipped declaration gives nothing');
  // A part the scope names and the file doesn't hold is told
  assert.deepEqual(found.sort(), ['KIND_WORDS', 'home.achievements']);
});

test('the routines\' terms (#146 slice 3): an English phrase across a name, a Greek word with its note, the owned stems', () => {
  const terms = parseGlossary(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  // An English phrase is one checkable item, found word by word in a row across camelCase and snake_case
  assert.deepEqual(terms.get("Kid's routine").avoid, [
    { word: 'routine assignment', greek: false, checkable: true }, { word: 'ανάθεση', greek: true, checkable: true },
  ]);
  assert.deepEqual(formsIn('routineAssignments', 'routine assignment'), ['routine assignments']);
  assert.deepEqual(formsIn('routine_assignment_id', 'routine assignment'), ['routine assignment']);
  assert.deepEqual(formsIn('RoutineAssignment', 'routine assignment'), ['routine assignment']);
  assert.deepEqual(formsIn('ExerciseAssignment', 'routine assignment'), [], 'the exercises\' own assignment is not it');
  assert.deepEqual(formsIn('Οι αναθέσεις ρουτινών', 'ανάθεση'), ['αναθεσεις']);
  assert.deepEqual(formsIn('executionId', 'execution'), ['execution']);
  assert.deepEqual(formsIn('/api/executions/x', 'execution'), ['executions']);
  // A Greek _Avoid_ word with a note after it is the word: the note says why
  assert.deepEqual(terms.get('Task').avoid, [{ word: 'δουλειά', greek: true, checkable: true }]);
  assert.deepEqual(terms.get('Alarm').avoid, [{ word: 'Ειδοποίηση', greek: true, checkable: true }]);
  assert.deepEqual(terms.get('Close (a routine)').avoid, [{ word: 'Τέλος', greek: true, checkable: true }]);
  assert.deepEqual(formsIn('Η απλή ειδοποίηση', 'Ειδοποίηση'), ['ειδοποιηση']);
  assert.deepEqual(formsIn('Τέλος', 'Τέλος'), ['τελος']);
  assert.deepEqual(formsIn('Μόλις την τελειώσεις', 'Τέλος'), [], 'finishing a task is not the close\'s word');
  // The owned stems: every form of the alarm's and the chore's word, nothing else
  assert.deepEqual(stemIn('Ξυπνητήρι · του ξυπνητηριού · ξυπνητήρια', 'ξυπνητηρ'), ['ξυπνητηρι', 'ξυπνητηριου', 'ξυπνητηρια']);
  assert.deepEqual(stemIn('Ξύπνα! Ξυπνήσαμε!', 'ξυπνητηρ'), [], 'waking up is not the alarm');
  assert.deepEqual(stemIn('Δουλειά · δουλειές · Δουλειάς', 'δουλει'), ['δουλεια', 'δουλειες', 'δουλειας']);
  assert.deepEqual(stemIn('Δουλεύει κανονικά', 'δουλει'), [], 'it works is not a chore');
});

test('the group game\'s terms (#146 slice 4): bare session in every name, «μάθημα» but never «Μαθηματικά», the owned «κατηγορ»', () => {
  const terms = parseGlossary(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  assert.deepEqual(terms.get('Group game').avoid, [
    { word: 'exercise session', greek: false, checkable: true }, { word: 'school exercises', greek: false, checkable: true },
    { word: 'session', greek: false, checkable: true },
  ]);
  assert.deepEqual(formsIn('currentSession', 'session'), ['session']);
  assert.deepEqual(formsIn('/api/exercises/sessions/x', 'session'), ['sessions']);
  assert.deepEqual(formsIn('EXERCISE_SESSION_START', 'exercise session'), ['exercise session']);
  assert.deepEqual(formsIn('Daily school exercises per kid', 'school exercises'), ['school exercises']);
  assert.deepEqual(formsIn('GroupGame', 'session'), []);
  assert.deepEqual(terms.get('Category').avoid, [{ word: 'μάθημα', greek: true, checkable: true }]);
  // «Μαθηματικά» is a category's own label, which the stem alone would take: the given stem excepts it
  const notMaths = { stem: 'μαθημ', except: 'μαθηματικ' };
  assert.deepEqual(formsIn('Διαλέξτε μαθήματα: Μαθηματικά, Γλώσσα…', 'μάθημα'), ['μαθηματα', 'μαθηματικα'], 'what the stem alone takes');
  assert.deepEqual(formsIn('Διαλέξτε μαθήματα: Μαθηματικά, Γλώσσα…', 'μάθημα', notMaths), ['μαθηματα']);
  assert.deepEqual(formsIn('Το μάθημα · του μαθήματος', 'μάθημα', notMaths), ['μαθημα', 'μαθηματος']);
  assert.deepEqual(formsIn('Μαθηματικά', 'μάθημα', notMaths), []);
  // The category's own word, every form of it
  assert.deepEqual(stemIn('Κατηγορίες · της κατηγορίας · Διαλέξτε κατηγορία', 'κατηγορ'), ['κατηγοριες', 'κατηγοριας', 'κατηγορια']);
});

test('the lessons\' terms (#146 slice 5): step only right after script, a use found as written, the owned «επαναληψ»', () => {
  const terms = parseGlossary(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  assert.deepEqual(terms.get('Script step').avoid, [{ word: 'step (bare)', greek: false, checkable: false }]);
  assert.deepEqual(terms.get('Recall section').avoid.map((a: { word: string }) => a.word), ['Επανάληψη', 'review']);
  // A Greek item that is checked by its rule's `uses`, as written: the icon, or «Ξανά» alone
  assert.deepEqual(terms.get('Replay').avoid, [{ word: '🔁 Ξανά', greek: true, checkable: true }]);
  assert.deepEqual(terms.get('Piece').avoid, [{ word: 'chunk', greek: false, checkable: true }]);
  // A name says step only as script step: the block is a ScriptStep, its place `at`
  const step = { word: 'step', after: 'script' };
  for (const ok of ['ScriptStep', 'playScriptStep', 'scriptSteps', 'ScriptStepResult', 'scriptStepBody', 'at', 'nextAt']) assert.equal(nameSays(step, ok), false, ok);
  for (const bad of ['step', 'LessonStep', 'stepIndex', 'steps', 'recallStep', 'nextStep', 'lesson-step']) assert.equal(nameSays(step, bad), true, bad);
  // Without `after`, a listed name may still say the word (Deed's `chore`), any other may not
  assert.equal(nameSays({ word: 'chore', names: ['chore'] }, 'chore'), false);
  assert.equal(nameSays({ word: 'chore', names: ['chore'] }, 'choreId'), true);
  assert.equal(nameSays({ word: 'chunk' }, 'chunkSize'), true);
  // Revision item owns every form of «επανάληψη»; «Επαναληπτικό μάθημα» (a language book's lesson) is not one
  assert.deepEqual(stemIn('Επανάληψη, οι επαναλήψεις', 'επαναληψ'), ['επαναληψη', 'επαναληψεις']);
  assert.deepEqual(stemIn('Επαναληπτικό μάθημα', 'επαναληψ'), []);
});

test('the small words (#146 slice 6): the table read row by row, «a/b» as two items, an abbreviation as written', () => {
  const rows = parseSmallWords(readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf-8'));
  const row = (meaning: string) => rows.find((r: { meaning: string }) => r.meaning === meaning);
  assert.deepEqual(row('wrong try'), { meaning: 'wrong try', say: ['Δοκίμασε ξανά!'], avoid: ['Προσπάθησε ξανά!'] });
  assert.deepEqual(row('check an answer').say, ['Έλεγχος ✓']);
  assert.deepEqual(row('waiting for a parent').avoid, ['Αναμονή επιβεβαίωσης', 'Αναμονή έγκρισης']);
  assert.deepEqual(row("a kid's picture").avoid, ['φωτογραφία', 'εικονίδιο']);
  // «κεφ.» with its dot, never inside «κεφάλαιο»; a word in its other forms («την Έξοδο»)
  assert.deepEqual(smallWordIn(' · κεφ. 8', 'κεφ.'), ['κεφ.']);
  assert.deepEqual(smallWordIn('κεφάλαιο 8', 'κεφ.'), []);
  assert.deepEqual(smallWordIn('Με την Έξοδο σταματάει', 'Έξοδος'), ['εξοδο']);
  // «γονέας» by its own forms: «Γονείς» is γονιός's plural too
  assert.deepEqual(smallWordIn('ο γονέας, του γονέα', 'γονέας', 'γονεα'), ['γονεας', 'γονεα']);
  assert.deepEqual(smallWordIn('Γονείς', 'γονέας', 'γονεα'), []);
});
