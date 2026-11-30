import type { Exercise, Forgiveness } from '@shared/types';
import { answerTour, exerciseTour } from '../components/AssignmentPlayer.help';
import { deedsTour } from '../components/DeedsDrawer.help';
import { homeTour, routineTour } from '../components/Dashboard.help';
import { gameResultsTour, gameTour } from '../components/GroupGameScreen.help';
import { exercisesTour } from '../components/ExercisesDrawer.help';
import { LESSON_HELP_KINDS, lessonTour } from '../components/LessonPlayer.help';
import { EXAM_HELP_KINDS, examTour } from '../components/ExamPlayer.help';
import { gameSetupTour } from '../components/GroupGameSetup.help';
import { storeTour } from '../components/store/StoreModal.help';
import { historyTour } from '../components/store/KidHistory.help';
import { giftTour } from '../components/store/GiftForm.help';
import { problemTour, type ProblemHelpKind } from '../components/exercises/ProblemPlayer.help';
import type { Tour } from './tour';

// Every tour the owl can play, in every variant: what the voice is recorded from
// (scripts/help-lines.mjs). A new tour, or a new kind of exercise, goes here too.

const EXERCISE_TYPES: Record<Exclude<Exercise['type'], 'problem'>, true> = {
  'multiple-choice': true, 'true-false': true, 'match-pairs': true, ordering: true, 'fill-blank': true, 'number-input': true,
};
const PROBLEM_KINDS: Record<ProblemHelpKind, true> = {
  tag: true, paint: true, 'paint-all': true, calc: true, choice: true, numbers: true, order: true,
};
const types = Object.keys(EXERCISE_TYPES) as Exclude<Exercise['type'], 'problem'>[];
// The forgiveness ladder: the intros say what mistakes cost on each rung
const RUNGS: Forgiveness[] = ['forgiving', 'unforgiving'];
// A revision card on screen or not, a retry (#136) or not, an extra problem left on screen or not: the editions of the store and the drawer
const BOTH = [false, true];
// …lessons of her class in the library or not, and an exam of one she finished or not (#155; only with lessons)
const EDITIONS = BOTH.flatMap(revision => BOTH.flatMap(retry => BOTH.flatMap(extra => [
  { revision, retry, extra, lessons: false, exams: false }, { revision, retry, extra, lessons: true, exams: false }, { revision, retry, extra, lessons: true, exams: true },
])));

export const allTours = (): Tour[] => [
  homeTour(), routineTour(),
  ...EDITIONS.map(e => storeTour('u', e.revision, e.extra, e.retry, e.lessons, e.exams)), historyTour('u'), giftTour('u'),
  deedsTour('chore'), deedsTour('achievement'), ...EDITIONS.map(e => exercisesTour(e.revision, e.extra, e.retry, e.lessons, e.exams)),
  ...types.flatMap(t => RUNGS.map(r => exerciseTour('u', t, r))), ...types.map(t => exerciseTour('u', t, 'forgiving', true)), answerTour('u'),
  ...LESSON_HELP_KINDS.map(k => lessonTour('u', k)), ...EXAM_HELP_KINDS.map(k => examTour('u', k)),
  gameSetupTour(), gameTour(undefined), ...types.map(t => gameTour(t)), gameResultsTour(),
  ...(Object.keys(PROBLEM_KINDS) as ProblemHelpKind[]).flatMap(k => RUNGS.flatMap(r => [problemTour('u', k, r), problemTour('u', k, r, true)])),
];
