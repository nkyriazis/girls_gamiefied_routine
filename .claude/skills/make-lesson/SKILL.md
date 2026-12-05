---
name: make-lesson
description: Make a lesson package from the pages of the school books the owner asked (a chapter or part of one), through the stage harness (one headless session; the writer, the build checks, an independent reviewer, fixes). Use when the owner asks to make or prepare a lesson for some pages or a chapter. A dispatch only: the order lives in tools/lessons/recipes/make.json, the rules in the checks, the craft in the briefs.
---

# Make a lesson

This skill only dispatches. Don't plan the lesson's steps or apply its rules yourself.

1. **Which pages.** The pages the owner asked, and no more: the school goes over a few pages at a time, so never
   round out to the chapter (#160). What of the chapter lies outside them is a **remainder** (GLOSSARY.md), for a
   later request. If the owner named the PDF and its pages, use them. Otherwise find them as
   `.claude/skills/lesson-package/briefs/find.md` says (`python3 -I tools/edu-materials/index.py search …`): the
   PDF under `materials/pdf`, the PDF pages of the printed pages asked, the number printed on the first, and an id
   by printed pages, `<subject>-<grade letter>-<from>[-<to>]` (`istoria-g-41-43`, `kpa-e-46`); a whole chapter
   asked, `<subject>-<grade letter>-<chapter>` (`istoria-e-17`).
2. **Log the request** in `tools/lessons/work/requests.md` (git-ignored; columns Asked on | Asked | Package |
   Covers | Remainder | State; missing, start it with the header in `tools/lessons/README.md`): a row with today's date, the request as the owner put it, the
   id, the printed pages it covers, and State «making». A request already covered by a package (its pages are in
   one) gets its row too, with that package in brackets, and you ask the owner before making anything.
3. **Run it**, in the background (it takes 10–20 minutes), and wait for it to end:
   `ASKED="<what the owner asked for>" tools/lessons/make.sh <id> <pdf> <from> <to> <firstPrinted> "<the chapter, in words>"`
   ASKED is always set, from the request: it is the lesson's first line on every card (GLOSSARY.md: Asked), so the
   owner can tell what is done, in the kids' screens' words, «<Subject> σελίδες a–b», «<Subject> σελίδα a», or
   «<Subject> κεφάλαιο N» when a chapter was asked (never «κεφ.» or «σελ.»): «Ιστορία σελίδες 41–43», «ΚΠΑ σελίδα
   46», «Ιστορία κεφάλαιο 16». The chapter in words names the chapter the pages are in.
4. **Report** its last two lines, as they are:
   - `HARNESS done …`: the lesson is at `tools/lessons/work/<id>/lesson.md`. Give the owner the writer's report
     (the choices that are theirs, and the remainder) and the reviewer's notes. The report and the notes are in the
     run folder that the last line names. Fill the request's row: Covers, Remainder (the `leftOut` entries with
     `remainder: true`, or «—»), State «made».
   - `HARNESS stuck …` / `blocked …`: the reason as given, and the run folder's `events.jsonl` for what happened.
     Don't rerun it blindly. Show the owner, and loosen nothing to get past it. A page or two may be too little for
     a minimum (3 pieces, the exam bank's facts): the build says which, and the owner decides (more pages, or the
     lesson without an exam). State in the row: «stuck: <why>».
   - `HARNESS error …`: the harness failed, not the lesson. Read `hook-errors` in the run folder.

When the owner signs a package off (its voice signed, the zip made, sent), set its row's State to «signed» (or
«signed, sent»). The log is how the owner keeps track of what was asked and what is left: keep every request in it,
one row each, never deleted.
