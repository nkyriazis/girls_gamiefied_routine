import type { ExerciseAssignment } from '@shared/types';
import type { LessonRun } from '@shared/lessons';

// A parent's reset (#166, GLOSSARY.md: Reset) can land while the kid has that exercise or lesson open. A player keeps
// its own place (the problem's step, the lesson's script step), which the server no longer has: its next answer would
// name a place that isn't hers and read as wrong, again and again. So her screen closes the player when STATE shows
// it was reset, and she opens it again fresh from its card. These tell a reset from the moves a player makes itself.
// (Her exam closes by itself: a reset lesson is not finished, so it has no 📝 card, `examLessons`.)

type Progress = Pick<ExerciseAssignment, 'status' | 'attempts' | 'stepIndex'>;

/** An exercise went back: tries, step or finish taken away. Playing only ever adds them. */
export function exerciseWentBack(before: Progress, now: Progress): boolean {
    return now.attempts < before.attempts || (now.stepIndex ?? 0) < (before.stepIndex ?? 0)
        || (before.status === 'completed' && now.status === 'pending');
}

/** A lesson run went back: gone, or an earlier time through, or an earlier script step in the same one. A replay
 *  starts at 0 too, but as the next time through (`round` + 1), so it is not one. */
export function lessonWentBack(before: LessonRun | undefined, now: LessonRun | undefined): boolean {
    if (!before) return false;
    if (!now || now.round < before.round) return true;
    return now.round === before.round && now.at < before.at;
}
