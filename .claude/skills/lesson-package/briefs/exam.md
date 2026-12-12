# Brief: write the lesson's exam bank

The lesson exists. You add its **exam bank** (GLOSSARY.md: Exam bank, Exam fact, Exam set) to
`tools/lessons/work/<id>/lesson.src.json` as `exam`, and change nothing else in the file. When you end your turn the
build checks it (`tools/lessons/build.sh <id> --no-voice`); its lines say what is short or wrong.

**The code is the spec; read it first.** `shared/exam.ts`: the bank's fields (`ExamFact`, `ExamSet`, each field's
comment says what it is), the minimums the build holds you to (`EXAM_MIN`, defined in `shared/lessons.ts` beside its check `examProblems`), and the shapes the app draws from them
(`FACT_SHAPES`, `SET_SHAPES`: each says what it reads from a fact or set and when it `fits`). Write every field a shape
reads, on as many facts as you can, so every shape can be drawn. Nothing in this brief overrides that file; where they
seem to differ, the file is right and this brief is stale (say so in your report).

**What it is for.** After she has finished the lesson, she takes its exam: sheets drawn at random from your bank,
again and again. No sheet is written out: the app picks a fact, a shape, one of your wordings and some of your wrong
answers, so every word you write is read by her on its own, in any combination, with no text beside it. It is recall
with feedback: after the sheet she sees the right answer and the fact's sentence of the book
(`docs/research/adhd-long-text-study.md`: retrieval with feedback; easy, cued questions first; ADHD readers gain only
when they get most first tries right).

## What only you can judge

- **A fact** is one thing the pages asked teach (the lesson's pieces, never the chapter's remainder): who, what, where, when, why, what came of it. Facts may share a
  sentence. Cover every piece, most on what its key sentence says. No trivia (a number nobody learns, a name met once
  in passing). Its sentence must hold the fact on its own: the review shows it as «Το βιβλίο λέει».
- **Ways to ask** need no text in sight and each takes every right wording as its answer. Ask what the sentence says,
  not a detail of its wording.
- **Right wordings**: each true by the book, short, different words (not the same words reordered).
- **Wrong answers**: what a child who half read it would give (a name, place or date from elsewhere in the chapter,
  the opposite cause, a near miss). Never also true by the chapter, never silly. The right wordings must not stand
  out by form among them: not the only ones with a given first word («Με…»), an article (or none), the singular or
  the plural, a number, a digit or a year, and not far longer. No «Μόνο», «Ποτέ», «Καθόλου» in a wrong answer.
- **Statements** (true and false): a false one changes one thing a child could mix up (who, where, the cause); never a
  negation trick («δεν»), a trap of wording, or an absolute word («Μόνο», «Ποτέ», «Καθόλου», «Πάντα»).
- **Blanks**: your sentence with the key word's gap, the word in the case the gap needs, and decoys of the same kind
  and case that don't fit by the book.
- **Sets**: the book must give the order of an order set; each pair's side fits only its partner; each card fits only
  its box. Its question says what to do in the kids' words («Βάλε στη σειρά που έγιναν.»).

## Words

The same to every child: no «έτοιμη/έτοιμος», no «ποια/ποιος» addressed to her, no gendered adjective about her.
Singular, short, the book's words, plain Greek. No abbreviations, no brackets.

**How many.** Write the minimum the build asks and at most 2 more: `examFactsNeeded` facts (6 a page, at least 15,
at most 25) plus at most 2, and `EXAM_MIN.sets` sets plus at most 2. Every string is written, read and reviewed: a
bigger bank costs more and isn't better (banks of 22-26 facts where 15-18 were needed, 2026-12).

**Too few facts.** If the pages don't hold the minimum of good facts, never
reach it with trivia, a fact twice in other words, or a fact from a page not asked: take `exam` out of the source
again (the lesson builds as it was), write in your report how many facts the pages hold and which minimum they
miss, and declare yourself blocked. The owner decides.

Also write in your report: the pieces with few facts and why, and anything you left out of the bank.
