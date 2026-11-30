// Which lessons' exams a kid can take (#155): a lesson of her class whose package has an exam bank, once she has
// reached its end (a replay after that keeps it open: `round` counts only times through she started from the end).
// The ✏️ card, the drawer's and the store's owl editions all ask this, so they show the same thing.
import type { LessonRun, LessonSummary } from '@shared/lessons';

export function examLessons(user: { id: string; grade?: number }, lessons: LessonSummary[], runs: LessonRun[]): LessonSummary[] {
  if (!user.grade) return [];
  return lessons.filter(l => l.grade === user.grade && l.exam && runs.some(r =>
    r.userId === user.id && r.lessonId === l.id && (!!r.completedAt || r.round > 1)));
}
