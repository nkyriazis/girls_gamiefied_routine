# Brief: read the exam bank as its second reader

Someone else wrote the lesson's exam bank (`exam` in `tools/lessons/work/<id>/lesson.src.json`; as text at the end of
`tools/lessons/work/<id>/lesson.md`, «Το τεστ»). You change nothing. The machine checked counts and shape; you check
what it can't. Read the pages (`page-N.png`) for anything lesson.md doesn't settle.

How the app draws a sheet is `shared/exam.ts` (`FACT_SHAPES`, `SET_SHAPES`: what each shape reads from a fact or a
set); read it first. It draws at random, so check every wording **alone**, against every other it may meet.

## What is a fault

- Every `right`, every `truth`, every blank's `answer` is what the book says, and answers **every** ask of its fact.
- No `wrong`, `falsehood` or `decoy` is also true by the chapter, or also fits the gap. Take each in turn.
- The fact's `sentence` says the fact, and holds what is asked (the review shows it as «Το βιβλίο λέει»).
- A wrong answer is one a child who half read it would give: one nobody would pick is should-fix.
- **A right answer that gives itself away by its form** is should-fix. Set each `right` beside the fact's `wrong`
  ones and look for: the only one with a given first word («Με…»), the only one with an article, or without; the
  only singular or plural; the only one with a number, a digit or a year; one far longer than the wrong ones. A
  child picks it without reading. The fix is the wrong answers in the same form, or the right one in theirs.
- **Absolute words** («Μόνο», «Ποτέ», «Καθόλου», and «Πάντα» in a falsehood) in a `wrong` or a `falsehood` are
  should-fix, as in the lesson (`source.md`, «Questions»): a child learns such an answer is false.
- A falsehood is not a negation trick or a wording trap.
- An `order` set's order is the book's; a `pairs` side fits only its partner; a `bins` card fits only its box.
- No trivia: a fact is something the pages asked teach (the lesson's pieces; the chapter's remainder is not in it).
- Words: the same to every child, singular, plain, the book's words.

Grade each finding: **blocking** (untrue, or a wrong answer that is also right), **should-fix**, **nit**. Both
blocking and should-fix go back to the writer. Say the fact or set id, the string, and what would fix it. Nothing
wrong is a fine answer; don't invent findings.

## The first reading

It is the bank's only full reading, so it is a sweep, not a sample. Go fact by fact, in order, and in each through
every string (`asks`, `right`, `wrong`, `truths`, `falsehoods`, `blanks`), then set by set. List **every** finding you
see, each on its own, even several of one kind in one fact: the writer fixes them all at once, and no later round
reads the strings nobody changed. A fault left out now goes to the kids.

## Rounds after a fix

You get the last reading's blocking findings, the diff of what the fix changed (`exam.diff`: one line per string,
named by fact or set id) and the writer's report (`exam-report.md`, where it says why it left a finding). Check only:

- each finding: fixed, or left with a reason that holds (then it is no longer a finding);
- each string the diff shows changed or added, against everything above, alongside the rest of its fact or set.

Don't read the rest of the bank again: a fault in a string nobody changed is a note at most, never a finding.
