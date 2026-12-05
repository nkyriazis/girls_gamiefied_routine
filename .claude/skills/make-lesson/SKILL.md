---
name: make-lesson
description: Make a lesson package from a chapter of the school books, through the stage harness (one headless session; the writer, the build checks, an independent reviewer, fixes). Use when the owner asks to make or prepare a lesson for a chapter. A dispatch only: the order lives in tools/lessons/recipes/make.json, the rules in the checks, the craft in the briefs.
---

# Make a lesson

This skill only dispatches. Don't plan the lesson's steps or apply its rules yourself.

1. **Which pages.** If the owner named the PDF and its pages, use them. Otherwise find them as
   `.claude/skills/lesson-package/briefs/find.md` says (`python3 -I tools/edu-materials/index.py search …`): the
   PDF under `materials/pdf`, the first and last PDF page of the chapter, the number printed on the first page, and
   an id `<subject>-<grade letter>-<chapter>` (istoria-e-17).
2. **Run it**, in the background (it takes 10–20 minutes), and wait for it to end:
   `ASKED="<what the owner asked for>" tools/lessons/make.sh <id> <pdf> <from> <to> <firstPrinted> "<the chapter, in words>"`
   ASKED is the lesson's first line on every card (GLOSSARY.md: Asked), so the owner can tell what is done: the
   owner's request in the kids' screens' words, «<Subject> κεφάλαιο N» or «<Subject> σελίδες a–b» (never «κεφ.» or
   «σελ.»): «Ιστορία κεφάλαιο 16», «Γεωγραφία σελίδες 52–54».
3. **Report** its last two lines, as they are:
   - `HARNESS done …`: the lesson is at `tools/lessons/work/<id>/lesson.md`. Give the owner the writer's report
     (the choices that are theirs) and the reviewer's notes. The report and the notes are in the run folder that
     the last line names.
   - `HARNESS stuck …` / `blocked …`: the reason as given, and the run folder's `events.jsonl` for what happened.
     Don't rerun it blindly. Show the owner, and loosen nothing to get past it.
   - `HARNESS error …`: the harness failed, not the lesson. Read `hook-errors` in the run folder.
