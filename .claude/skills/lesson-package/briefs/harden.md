# Brief: harden the rules from a judge's findings

A judge read lessons blind and listed what is wrong in them. Each finding is a mistake a writer made and a reader
let through. Your job is that it can't happen unseen again: a check where a machine can decide it, a line of a
brief where only judgment can, and nothing general where it was one lesson's slip. You never decide that a rule
binds: what you add is **pending**, and only the owner promotes it (`.claude/skills/lesson-package/SKILL.md`).

Read first: `tools/lessons/test/check.mjs` (its top says the three kinds of check), `tools/lessons/test/regress.mjs`
(the good made-up lesson and its cases), `.claude/skills/lesson-package/MAP.md` (which rule lives where),
`corrections.md` (its top says how a row is written) and the briefs in `briefs/`.

## Sort each finding

- **Already covered**: a check or a brief line says it. If a check exists and the lesson still passed it, the check
  misses this case: that is a *machine* finding about the check (say which), not a new rule.
- **Machine**: decidable from the lesson's files and the pages' text alone, with few false alarms. Examples: a
  true/false that repeats a sentence of its piece; a wrong option made of words only a later piece has; the right
  option far the longest.
- **Judgment**: needs reading for meaning («a card that fits both boxes», «a near miss»). Its home is the brief
  of the role that should have done it (the writer, `source.md`) and of the one that should have caught it (the
  second reader, `critique.md`).
- **Local**: true only of this lesson (a wrong answer key, a fact). Its fix is that lesson's, nothing general.
- **Not a mistake**: the judge was wrong or asked for taste. Say why.

The same mistake found by two judges or in two lessons is one finding.

## A machine finding becomes a pending check

1. In check.mjs, in the pending part: a comment with the why (one line: what it costs her) and where it was found
   (the judge, the lesson, the date), then `pending('<name>', ok, detail)` and `how('<what to do>')`. Never touch
   another check, never write `check(` (that binds: the owner's).
2. In regress.mjs: a case that breaks the good lesson in exactly this way and names your check. Keep the made-up
   lesson's own words (a school garden, never a book's).
3. `docker run --rm -v "$PWD":/w -w /w node:24-alpine node tools/lessons/test/regress.mjs`: every case caught, the
   good lesson still passing.
4. `tools/lessons/test/sweep.sh '<your check names>'`: it must hit the lesson the finding is about, and every
   other hit you look at (open the lesson): real, or tighten the check until it is gone. A check that cries wolf
   gets switched off; one with a false hit left is worse than none. Report every hit with real/false.
5. Can't make it precise: it is a judgment finding.

## A judgment finding becomes a pending row

One row at the end of `corrections.md`'s table: when (today), lesson, the kind of mistake in a line (never the
book's words: the file is public), home (the brief file and section, and critique.md if the reader should catch
it), status `pending`. Don't edit the briefs yourself.

## Rules

Change only check.mjs's pending part, regress.mjs's cases and corrections.md's table. Never a lesson, a brief, an
enforced check or another case. `tools/lessons/work/` is git-ignored and holds the books' text: never copy a word
of it into these files.
