import type { Chore, ChoreKind } from './types';

// The two kinds of chore (GLOSSARY.md): a chore, a job around the house (🧹), and an achievement, something
// done outside the app (🌟). Whatever names a chores[] item names it by its kind, with these nouns: the kids'
// drawers and the parents' page (frontend components/choreKinds.ts builds its words on them) and the server's
// warnings about data.json (configChecks.ts, cron.ts), which the parents' page shows as they come. «Δουλειά»
// is a chore only, never an achievement; a sentence about both kinds names both.

/** A chore's kind: a chore unless it says otherwise. */
export const kindOf = (chore: Pick<Chore, 'kind'>): ChoreKind => chore.kind ?? 'chore';

/** Each kind's noun: alone, with its article, in the plural (both feminine, so the rest of a sentence fits either). */
export const KIND_NOUNS = {
  chore: { one: 'δουλειά', the: 'η δουλειά', many: 'δουλειές', theMany: 'οι δουλειές' },
  achievement: { one: 'επιτυχία', the: 'η επιτυχία', many: 'επιτυχίες', theMany: 'οι επιτυχίες' },
} as const satisfies Record<ChoreKind, Record<string, string>>;

/** A word with its first letter capital: «Δουλειές». */
export const capital = (s: string): string => s.charAt(0).toLocaleUpperCase('el') + s.slice(1);

/** One item at a sentence's start, by its kind and title: «Η επιτυχία «Βοήθησα φίλο»». */
export const choreNamed = (chore: Pick<Chore, 'kind' | 'title'>): string => `${capital(KIND_NOUNS[kindOf(chore)].the)} «${chore.title}»`;
