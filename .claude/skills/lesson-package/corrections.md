# Corrections: what the owner fixed, and what became of it

Every correction the owner makes to a lesson gets a row here, so the same mistake is not made twice and nothing
changes on its own. The main session adds rows (status `pending`) when a lesson is revised from the owner's
notes (`NOTES=… make.sh` proposes them in its report), and a `harden.md` agent adds the judgment findings of a blind
judge; nothing else writes here.

- A row names the **kind** of mistake in a line. It never quotes the book (this file is public).
- **home**: where a rule for it would live: a check (`tools/lessons/test/check.mjs`), a line of a brief
  (`briefs/<file>.md`), or «this lesson only».
- **status**: `pending` (noted; no agent acts on it yet) → `promoted` (the owner agreed: the check or the brief
  line exists, and for a check its case is in `tools/lessons/test/regress.mjs`) or `declined`. Only the owner
  promotes, in a PR they review. A promoted row stays: with its regress case it is the example that keeps the
  mistake caught.
- An agent making a lesson reads the briefs, not this file: a pending row changes nothing until it is promoted.
- The rows from before this file existed (2026-11-28) were rebuilt from the old skill's examples and the git log;
  their lesson is a best guess.

| when | lesson | the owner's correction | home | status |
|---|---|---|---|---|
| before 2026-11-28 | geografia-e-13 | wrong options nobody would pick | briefs/source.md «Questions», briefs/critique.md | promoted |
| before 2026-11-28 | geografia-e-13 | a question on a map asked about something off the chapter's subject | briefs/source.md «Pictures», briefs/critique.md | promoted |
| before 2026-11-28 | fysika-e-40-41 | a piece ended on a sentence announcing what the book says next | briefs/source.md «Pieces»; check «no piece ends on a sentence that announces…» (pending, catches only «:») | promoted (brief), pending (check) |
| before 2026-11-28 | several | everyday words glossed, burying the hard ones | checks «at most 4 hard words a piece», «about 3 hard words a piece»; briefs/source.md | promoted |
| before 2026-11-28 | fysika-e-40-41 | a caption made into a piece spoke of a photo that was not beside it | check «a sentence that points at a picture has the picture on its piece»; regress «a sentence about a photo that isn't there» | promoted |
| 2026-11-28 | several | the agent's own text had brackets and abbreviations the owl stumbles on | check «your own text is written as it is said»; regress «brackets in a question» | promoted |
| 2026-11-28 | istoria-e-17-e, istoria-e-17-d | a question with more than one right answer: a sort card that fits both boxes, a match pair two lefts could take (solvable only by elimination), a main-idea find-sentence where another sentence of the piece is as fair | briefs/source.md «Questions» (each card, pair and keyed sentence right in one place only); briefs/critique.md «True to the book» (a wrong option, card, pair or sentence is not also true by the chapter) | pending |
| 2026-11-28 | istoria-e-17-c, istoria-e-17-d, istoria-e-17-e | the same question asked twice: an explain repeating the ask just before it, or a recall question asking again in near the same words what a piece's question asked (a recall question comes back to a fact in a new form) | briefs/source.md «The script» (explain, recall) and «Questions»; briefs/critique.md «Fit for her» | pending |
| 2026-11-28 | istoria-e-17-e, istoria-e-17-c | a match-pairs whose pairs are not one kind (a person with a deed among words with meanings), so the prompt fits only some, with right sides near the same | briefs/source.md «Questions» (one kind of pair, the prompt naming it, right sides that differ); briefs/critique.md «Fit for her» | pending |
| 2026-11-28 | istoria-e-17-c | a spot asks to tap a place by its full name while the picture prints it shortened, and the question doesn't say how it is printed | briefs/source.md «Pictures» (name the place as printed, or say how); briefs/critique.md «Fit for her» (a picture question answerable from the picture) | pending |
| 2026-11-28 | istoria-e-17-a | a wrong option only half from a later section (a people she has read about paired with one she hasn't): the check needs every word of it from later, so it misses this | briefs/source.md «Questions» (near misses); briefs/critique.md | pending |
| 2026-11-28 | istoria-e-17-a, istoria-e-17-d | a single everyday word of a wrong option met only in a later section: judged a fair near miss; only a name or two or more words from later count | briefs/source.md «Questions» (near misses); briefs/critique.md | pending |
| 2026-11-28 | geografia-e-26, kpa-e-a4 | a true-false statement with an «all/none» word where that word is the very fact the piece teaches: fair, not a trick; only always/never/only/at all stay suspect | briefs/source.md «Questions» (true-false); briefs/critique.md | pending |
| 2026-11-28 | istoria-e-17-c, istoria-e-17.prev, istoria-e-17-e | a true-false statement copied from its sentence: compared with the sentence and its plain version one at a time (a statement mixing a clause of each is not a copy), and a statement of fewer than 3 content words is too short to judge | briefs/source.md «Questions» (true-false); briefs/critique.md | pending |
| 2026-11-28 | istoria-e-17, istoria-e-17.prev | a section's introduction of a people dropped, excused because an earlier section mentions them in passing: only the section's own introduction counts | briefs/source.md «Pieces» (introductions kept); briefs/critique.md «True to the book» | pending |
| 2026-11-28 | istoria-e-17-c | a section whose first part (who a people were) is cut while about half the section stays: the half-left-out check misses it, the introductions check catches it | briefs/source.md «Pieces» (introductions kept); briefs/critique.md «True to the book» | pending |
