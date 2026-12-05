// Which lessons' exams a kid can take (#155): a lesson of her class whose package has an exam bank, once she has
// reached its end (a replay after that keeps it open: `round` counts only times through she started from the end).
// Her own screen's «📖 Μαθήματα» button and popup (#165) and their owl ask this, so they show the same thing.
import type { LessonRun, LessonSummary } from '@shared/lessons';

export function examLessons(user: { id: string; grade?: number }, lessons: LessonSummary[], runs: LessonRun[]): LessonSummary[] {
  if (!user.grade) return [];
  return lessons.filter(l => l.grade === user.grade && l.exam && runs.some(r =>
    r.userId === user.id && r.lessonId === l.id && (!!r.completedAt || r.round > 1)));
}

/** The library's lessons for her class (her own screen's «📖 Μαθήματα»): a parent asks her to open one. */
export const myLessons = (user: { grade?: number }, lessons: LessonSummary[]): LessonSummary[] =>
  user.grade ? lessons.filter(l => l.grade === user.grade) : [];
