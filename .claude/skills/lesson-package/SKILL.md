---
name: lesson-package
description: Prepare a long-text lesson package (Ιστορία, Γεωγραφία, ΚΠΑ, Φυσικά…) from the pages of the mirrored school books the owner asked (a chapter or part of one), for the kids' lessons library. Use when asked to "prepare", "make a lesson/package" for some pages or a chapter, or to change one.
---

# Lesson package: from the pages asked to a `.zip` for the library

A lesson covers **the pages the owner asked, no more** (#160): the school goes over a few pages at a time, not a
whole chapter. What of the chapter lies outside them is a **remainder** (GLOSSARY.md): not taught, not a gap, named
in the source's `leftOut` with `remainder: true` and done when it is asked. The id is by printed pages,
`<subject>-<grade letter>-<from>[-<to>]` (`istoria-g-41-43`), or by chapter when a whole one was asked.

A lesson is **content** (short pieces of the book's own sentences, its pictures, its hard words) and a **script**
(the steps the kid goes through, each a block of the player's library). It is for a girl of 10 with ADHD: short
reading, answered at once, feedback that points back into the text, effort rewarded often, the body allowed to
move; no clock, no lives, no penalties (why: `docs/research/adhd-long-text-study.md`).

You don't make it by hand. **`tools/lessons/make.sh`** (the `make-lesson` skill dispatches it) runs it in one
headless session driven by the stage harness (`tools/harness`, its README): the writer writes, the build's checks run
on every stop, a fresh reviewer reads it against the book and the pictures, the writer fixes with its context intact,
up to 3 review rounds; then the same for its exam bank (#155: `briefs/exam.md`, `briefs/exam-critique.md`; the bank's
fields, minimums and drawn shapes are `shared/exam.ts`, never restated in a brief). The order and the routing are the recipe (`tools/lessons/recipes/make.json`), the rules the
checks, the craft the briefs; a hook refuses any write outside the lesson's source and the run's report. Scripts
(`tools/lessons/`, its README) do everything a machine can decide. (The `lesson` and `harden` workflows were retired:
each of their agents started fresh; the harness makes a lesson in 7–9 minutes where the workflow took 19.)

## The runs

| Run | What happens | Then you |
|---|---|---|
| `tools/lessons/make-many.sh <file>`, one line per lesson: `ASKED="<what the owner asked for>" <id> <pdf> <from> <to> <firstPrinted> "<chapter>"` (find the pages per `briefs/find.md`; ASKED, always: «<Subject> σελίδες a–b», «<Subject> σελίδα a» or «<Subject> κεφάλαιο N», the first line on every card, GLOSSARY.md: Asked; first a row in the request log, below). Side by side by default; `JOBS=1` only when the owner says limits are near | each: pages and pictures measured, `lesson.src.json` written, the build until it passes, the reviewer, fixes, the voice started in the GPU queue, the exam bank; then the zips (`voices.sh`, only what is missing); `HARNESS done/stuck/blocked/error` and a voice line each | show the owner `work/<id>/lesson.md`, the writer's report (with the remainder) and the reviewer's notes (the run folder); a run stuck at `exam_review` is packed all the same, and its open exam findings go in the report; fill the request's row. Wait. |
| `tools/lessons/exam.sh <id>` | the exam stages alone, on a lesson made before #155: the bank written, built, read, fixed | show the owner the bank at the end of `work/<id>/lesson.md` («Το τεστ»); `build.sh <id>` and import the zip again. |
| `NOTES="<verbatim>" tools/lessons/make.sh …` (same args) | the owner's notes applied to the lesson, then the same | the same; add the report's proposed corrections to `corrections.md` as pending rows. |
| `tools/lessons/voices.sh <ids>` (make-many runs it), then `tools/lessons/signoff.sh page` | the voice recorded (only what is new) and listened to; the sign-off page if names, terms, numbers or new rules wait (other words pass unheard: `tools/lessons/speech/README.md`) | publish `work/.signoff/review.html` (Artifact, `capabilities {db: {}}`, the same link every round), send the link, wait. |
| save the page's `verdicts` (ArtifactData `list`) as `work/.signoff/verdicts.json`; `tools/lessons/signoff.sh apply work/.signoff/verdicts.json <ids>`, then `tools/lessons/guard.sh snap -` | the owner's answers into the speech rules; signed lessons zipped; their rows in the request log say «signed» | a respelling: judge word or pattern with `briefs/speech.md` (a pattern is a pending rule), then `voices.sh` again for what waits. |
| `tools/lessons/video.sh <id>` | the lesson played through | send the owner the `.mp4` (the file: it holds the book's text). |
| after a blind judge: one agent with `briefs/harden.md` and the findings | findings into pending checks (with regress cases) and pending brief rows | the owner promotes in a PR. |

A run that ends `stuck`, `blocked` or `error` is shown to the owner as it is. Don't finish it by hand. One stuck at
`exam_review` is packed all the same (its lesson and bank build); its open findings are the owner's to judge.

Nothing a machine checks proves the history or the geography right: the owner's reading does. Never say a lesson
is right; say what was checked and by what.

## The request log

`tools/lessons/work/requests.md` (git-ignored, beside the lessons) keeps every request the owner passes on, one row
each, never deleted: `Asked on | Asked | Package | Covers | Remainder | State`. Add the row when the request comes
(State «making»; a request whose pages a package already covers names it in brackets, and you ask the owner), fill
Covers and Remainder when the run ends (the remainder from `leftOut`'s `remainder: true` entries, «—» for none), and
set State when it changes («stuck: <why>», «made», «signed», «signed, sent»). A later request that takes a remainder
says so in its Covers. The file is the owner's record, not a lesson's: only the main session writes it, never a
harness stage.

## Where each rule lives

- A machine can decide it: `tools/lessons/test/check.mjs`, with its why beside it and what to do printed under a
  line that doesn't pass.
- It must be judged: one brief per step in `briefs/`: `find.md`, `source.md` (pieces, hard words, questions,
  pictures, the ADHD mask, words), `fix.md`, `pictures.md`, `critique.md`, `speech.md`.
- It is how a script behaves: that script (`tools/lessons/README.md`).
- `MAP.md` lists every rule and its home. A new rule gets a row there and exactly one home.

## Guardrails

The lessons get better by correction, and only the owner changes what "right" means.

- The owner's corrections become rows in `corrections.md`, **pending**. A pending row changes no agent's work.
  The owner promotes one, in a PR they review: it becomes a check (first `pending` in check.mjs, which fails
  nothing, then enforced) or a line of a brief. Promoted rows stay, each check with a case in
  `tools/lessons/test/regress.mjs`, so a past mistake stays caught.
- Agents never loosen, skip or delete a check, never edit a brief or a script, never touch another lesson.
  The harness lets the writer write only its lesson's source and report; `tools/lessons/guard.sh` compares the rest
  around a manual stage and runs regress.mjs.
- Only the owner signs off the owl's words, on the page. Never write a verdict, never edit a `status` or a case
  in `tools/lessons/speech/rules.json`. An agent may add a rule, pending.
- A lesson that can't meet a check is reported, not bent, and the check is not changed to let it through.
- `tools/lessons/work/` holds the book's text and pictures and is git-ignored: none of it goes in a tracked file
  or a public page.
- Every stage logs how long it took (`tools/lessons/work/rounds.jsonl`); `node tools/lessons/speech/rounds.mjs`
  shows the rounds. Each should be shorter than the last; when one isn't, say why.

One small change by hand: the same scripts in the same order, with the brief of the step you are doing.
`tools/lessons/README.md` lists them.
