import type { HelpStep, Tour } from '../help/tour';

// The owl in the exercises drawer: every kid's exercises of the day.

// «Επανάληψη» is on a card only when it comes from a lower grade's pool (#49). While one is
// on screen the tour is its own edition (`exercises-revision`, `store-revision`): the owl
// wiggles once, the first time the pill appears, and says the bubble where it can point at it.
export const REVISION: HelpStep = {
  el: 'exercises.revision', title: 'Επανάληψη', text: 'Μια άσκηση από την προηγούμενη τάξη, για να θυμάσαι όσα έμαθες.', side: 'bottom',
};

// «🔁 Ξανά» is on a card that retries an item shown worked to her (#136): its own edition again
// (`exercises-retry`, `store-retry`, between revision and extra when they are on screen too).
export const RETRY: HelpStep = {
  el: 'exercises.retry', title: 'Ξανά', text: 'Σε μια τέτοια σε βοήθησα. Τώρα δοκίμασε χωρίς βοήθεια!', side: 'bottom',
};

// An extra problem left with ✕ is a card above «Κι άλλο πρόβλημα» (#67), on screen only while one
// waits: its own edition again (`exercises-extra`, `store-extra`, with revision `…-revision-extra`).
export const EXTRA: HelpStep = {
  el: 'exercises.extra', title: 'Για μετά', text: 'Ένα έξτρα πρόβλημα που άνοιξες. Πάτα το και συνεχίζεις από εκεί που έμεινες.', side: 'top',
};

// The lessons of her class (the library's long-text lessons), under her exercises: on screen only once a parent
// has imported one for her class, so its own edition too (`…-lessons`, last in the id).
export const LESSONS: HelpStep = {
  el: 'exercises.lessons', title: 'Μαθήματα', text: 'Εδώ είναι τα μαθήματα για διάβασμα. Πάτα ένα όταν σου το ζητήσουν.', side: 'top',
};

// A lesson's exam (#155), under her lessons: on screen once she has finished a lesson that has one (`…-exams`)
export const EXAMS: HelpStep = {
  el: 'exercises.exams', title: 'Τεστ', text: 'Τελείωσες ένα μάθημα; Εδώ είναι το τεστ του. Κάθε φορά έχει καινούργιες ερωτήσεις.', side: 'top',
};

/** The edition's id: the screen's own, then what is on screen that the plain one doesn't explain. */
export const editionId = (base: string, revision: boolean, extra: boolean, retry = false, lessons = false, exams = false) =>
  [base, revision && 'revision', retry && 'retry', extra && 'extra', lessons && 'lessons', exams && 'exams'].filter(Boolean).join('-');

export const exercisesTour = (revision = false, extra = false, retry = false, lessons = false, exams = false): Tour => ({
  id: editionId('exercises', revision, extra, retry, lessons, exams),
  steps: [
    { el: 'exercises.kid', title: 'Οι ασκήσεις σου', text: 'Κάθε παιδί έχει τις δικές του ασκήσεις για σήμερα.', side: 'left' },
    { el: 'exercises.card', title: 'Μια άσκηση', text: 'Πάτα την για να την ξεκινήσεις. Δεξιά βλέπεις πόσα αστέρια δίνει.', side: 'left', demo: 'tap' },
    ...(revision ? [REVISION] : []),
    ...(retry ? [RETRY] : []),
    ...(extra ? [EXTRA] : []),
    { el: 'exercises.more', title: 'Κι άλλο πρόβλημα', text: 'Τελείωσες; Ζήτα κι άλλο πρόβλημα, για κι άλλα αστέρια.', side: 'left' },
    ...(lessons ? [LESSONS] : []),
    ...(exams ? [EXAMS] : []),
  ],
});
