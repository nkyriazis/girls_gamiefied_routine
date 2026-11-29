import type { Deed, DeedKind } from './types';

// The two kinds of deed (GLOSSARY.md, Deed): a chore, a job around the house (🧹), and an achievement, something
// done outside the app (🌟). Whatever names a deeds[] item names it by its kind, with these nouns: the kids'
// drawers and the parents' page (frontend components/deedKinds.ts builds its words on them) and the server's
// warnings about data.json (configChecks.ts, cron.ts), which the parents' page shows as they come. «Δουλειά»
// is a chore only, never an achievement; a sentence about both kinds names both.

/** A deed's kind: a chore unless it says otherwise. */
export const kindOf = (deed: Pick<Deed, 'kind'>): DeedKind => deed.kind ?? 'chore';

/** Each kind's noun: alone, with its article, in the plural (both feminine, so the rest of a sentence fits either). */
export const KIND_NOUNS = {
  chore: { one: 'δουλειά', the: 'η δουλειά', many: 'δουλειές', theMany: 'οι δουλειές' },
  achievement: { one: 'επιτυχία', the: 'η επιτυχία', many: 'επιτυχίες', theMany: 'οι επιτυχίες' },
} as const satisfies Record<DeedKind, Record<string, string>>;

/** A word with its first letter capital: «Δουλειές». */
export const capital = (s: string): string => s.charAt(0).toLocaleUpperCase('el') + s.slice(1);

/** One item at a sentence's start, by its kind and title: «Η επιτυχία «Βοήθησα φίλο»». */
export const deedNamed = (deed: Pick<Deed, 'kind' | 'title'>): string => `${capital(KIND_NOUNS[kindOf(deed)].the)} «${deed.title}»`;
