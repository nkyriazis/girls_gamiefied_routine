import type { ExerciseAssignment } from '@shared/types';

// A kid's exercises of today as a parent sees them in her sheet from Σήμερα (#166): where each one is, and
// whether it has been started, so a parent can reset it (GLOSSARY.md: Reset) when the other kid played it.

type Played = Pick<ExerciseAssignment, 'status' | 'attempts' | 'stepIndex' | 'mistakes' | 'shown' | 'starsAwarded'>;

/** Anything done on it: an answer, a step, a mistake, a step shown, or finished. A fresh one has nothing to reset. */
export function started(a: Played): boolean {
    return a.status === 'completed' || a.attempts > 0 || (a.stepIndex ?? 0) > 0
        || !!a.mistakes?.some(m => m > 0) || !!a.shown?.length;
}

/** Where it is, in a few words: «δεν ξεκίνησε», «στο βήμα 2 από 4 · 1 λάθος», «έγινε · ⭐3». */
export function whereItIs(a: Played, steps?: number): string {
    if (a.status === 'completed') return `έγινε · ⭐${a.starsAwarded ?? 0}`;
    if (!started(a)) return 'δεν ξεκίνησε';
    const wrong = (a.mistakes ?? []).reduce((n, m) => n + m, 0) || (steps ? 0 : a.attempts);
    const at = steps ? `στο βήμα ${(a.stepIndex ?? 0) + 1} από ${steps}` : 'ξεκίνησε';
    return wrong > 0 ? `${at} · ${wrong} ${wrong === 1 ? 'λάθος' : 'λάθη'}` : at;
}

/** The toast after a reset: the stars it paid stay where they went, and the parent may take them back. */
export function resetDone(name: string, title: string, paid: number): string {
    const done = `${name}: «${title}» μηδενίστηκε`;
    return paid > 0 ? `${done}. Τα ⭐${paid} που είχε δώσει μένουν· αφαιρούνται από τα αστέρια, αν χρειάζεται.` : done;
}
