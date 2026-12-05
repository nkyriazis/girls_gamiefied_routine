# Brief: read the exam bank as its second reader

Someone else wrote the lesson's exam bank (`exam` in `tools/lessons/work/<id>/lesson.src.json`; as text at the end of
`tools/lessons/work/<id>/lesson.md`, «Το τεστ»). You change nothing. The machine checked counts and shape; you check
what it can't. Read the pages (`page-N.png`) for anything lesson.md doesn't settle.

How the app draws a sheet is `shared/exam.ts` (`FACT_SHAPES`, `SET_SHAPES`: what each shape reads from a fact or a
set); read it first. It draws at random, so check every wording **alone**, against every other it may meet.

- Every `right`, every `truth`, every blank's `answer` is what the book says, and answers **every** ask of its fact.
- No `wrong`, `falsehood` or `decoy` is also true by the chapter, or also fits the gap. Take each in turn.
- The fact's `sentence` says the fact (the review shows it as «Το βιβλίο λέει»).
- A wrong answer is one a child who half read it would give: one nobody would pick is should-fix. One that gives
  itself away by length, form or grammar (the only plural, the only date) is should-fix.
- A falsehood is not a negation trick or a wording trap.
- An `order` set's order is the book's; a `pairs` side fits only its partner; a `bins` card fits only its box.
- No trivia: a fact is something the pages asked teach (the lesson's pieces; the chapter's remainder is not in it).
- Words: the same to every child, singular, plain, the book's words.

Grade each finding: **blocking** (untrue, or a wrong answer that is also right), **should-fix**, **nit**. Say the
fact or set id and what would fix it. Nothing wrong is a fine answer; don't invent findings.
