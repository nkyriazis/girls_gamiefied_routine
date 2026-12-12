# Lessons: the pages asked, as packages

A lesson is the pages of a reading subject (Ιστορία, Γεωγραφία, ΚΠΑ…) the school asked, a chapter or part of one,
cut into short pieces of the book's own
sentences, with its pictures, its hard words and the owl reading it aloud, and a **script**: the script steps the
kid goes through, each a block of the player's library (read, ask, sort, tap on a picture, move, explain…), the
last asks the recall section («Θυμάσαι;», `recall: true`). The words are GLOSSARY.md's (Lessons). The format (3) and
its checks are `shared/lessons.ts`; the shape is `backend/lesson.schema.json`; an older format is taken forward by
`shared/lessonMigrations.ts` (format 2 said `review` for `recall`). Why the blocks are what they are:
`docs/research/adhd-long-text-study.md`.

**The pages asked, no more** (#160). The school goes over a few pages at a time, so a lesson covers exactly the
printed pages the owner asked («Ιστορία σελίδες 41–43»), never rounded out to the chapter; a whole chapter only when
one was asked («… κεφάλαιο N»). Its id names them: `<subject>-<grade letter>-<from>[-<to>]` by printed pages
(`istoria-g-41-43`, `kpa-e-46`), `<subject>-<grade letter>-<chapter>` for a chapter (`istoria-e-14`). What of the
chapter lies outside the pages is the **remainder** (GLOSSARY.md): not taught and no gap, named in the source's
`leftOut` with `remainder: true` (`{ "section", "why": "σελίδα 44 και μετά", "remainder": true }`), printed by the
checks as a PASS line and at the top of lesson.md, and done when it is asked. Only the asked pages are rendered and
read by the checks, so a section cut by the page edge is covered for its part on them, and a sentence cut by the edge
stays out. A remainder never excuses a section on the pages. A minimum the pages can't meet (3 pieces; the exam
bank's facts, which follow the pages: `examFactsNeeded`, 6 a page, 15 to 25) is never padded: the build names it, the writer declares itself blocked, and the owner decides
(more pages, or the lesson without an exam).

**The request log**, `work/requests.md` (git-ignored, with the lessons): every request the owner passes on, one row
each, never deleted, kept by the main session (the `make-lesson` skill), never by a harness stage:

| Asked on | Asked | Package | Covers | Remainder | State |
|---|---|---|---|---|---|

A row is added when the request comes (State «making»; a request whose pages a package already covers names it in
brackets and waits for the owner), Covers and Remainder are filled when the run ends (the remainder from `leftOut`),
and State follows it («stuck: <why>», «made», «signed», «signed, sent»). A later request that takes a remainder says
so in its Covers.

How one is made: `make.sh` runs it in one headless session driven by the stage harness (`tools/harness`), whose
recipe is `recipes/make.json`: the writer writes the source, `build.sh --no-voice` checks it on every stop, a fresh
reviewer reads it against the book and the pictures, the writer fixes, up to 3 review rounds. As soon as that review
passes, `make.sh` starts the voice in the background (`voice.sh --warm`), which runs under the exam stages.
`make-many.sh` makes several lessons side by side (the default; `JOBS=1` one after another, when the owner says limits
are near) and then builds their zips with `voices.sh`, recording only what is missing. The sign-off and the video are
the scripts below, run by the main session; the skill (`.claude/skills/lesson-package/SKILL.md`)
says the order and holds the guardrails. Every rule has one home: a check here (`test/check.mjs`) when a machine can
decide it, a brief (`.claude/skills/lesson-package/briefs/`) when it must be judged, a script's behaviour otherwise;
the skill's `MAP.md` lists them all.

| Stage | Scripts, in order | Agents (one brief each) | The owner |
|---|---|---|---|
| make | `make-many.sh` (one line per lesson, side by side): `make.sh` each: `pages.sh` and `figures.sh` side by side, then the harness: `build.sh --no-voice` on every stop (it ends with `show.sh`, `regions.sh`); the voice ahead once the review passes | the writer (`source.md`), a reviewer (`critique.md`, `pictures.md`), then the exam's writer and reader (`exam.md`, `exam-critique.md`), in the same session | reads `work/<id>/lesson.md`; notes: `NOTES=… make.sh` |
| voice | `voices.sh` (run by `make-many.sh`; the GPU queue), `signoff.sh page` if names, terms or numbers wait | none | hears those words on the page |
| apply | `signoff.sh apply`, `guard.sh snap`, `voices.sh` for what changed, `signoff.sh page` if words still wait, `speech/rounds.mjs` | a respelling: a word or a pattern (`speech.md`) | hears what was respelled |
| review | `video.sh` | none | watches; imports the zip |

```bash
tools/lessons/pages.sh <pdf> <first> <last> tools/lessons/work/<id>   # the pages as images + text, to read
# write tools/lessons/work/<id>/lesson.src.json, following .claude/skills/lesson-package/briefs/source.md
tools/lessons/build.sh <id>          # → tools/lessons/work/<id>.zip   (--no-voice: skip the recording)
tools/lessons/show.sh <id>           # → tools/lessons/work/<id>/lesson.md, the lesson as text for the owner to read
tools/lessons/video.sh <id> [--read] # → tools/lessons/work/<id>.mp4, the lesson played through, to watch before importing
```

**The exam bank** (#155, `shared/exam.ts`): the make recipe goes on, after the lesson's review, to the exam stages
(`exam_write`, `exam_review`, `exam_fix`; briefs `exam.md`, `exam-critique.md`): the writer adds `exam` to the source
(facts of the chapter, each with ways to ask it, right and wrong answers, true and false statements and blanks, and
sets: events in order, pairs, two bins; the minimum and at most 2 more), the build checks its minimums, a fresh
reader reads every wording alone, since the app draws them at random. That first reading is a sweep that lists every
finding; after a fix the reader gets those findings and `exam.diff` (what the fix changed, string by string, written by
`exam-diff.py` in the exam stages' checks) and checks only those (the harness's `recheck_brief`), so the loop ends
instead of finding new things each round (`docs/research/lesson-cost.md`). Should-fix still blocks. A lesson made before gets it with `exam.sh <id>` (then `build.sh <id>` and import
the zip again; the voice is unchanged, the exam has no clips). `show.sh` prints it at the end of lesson.md («Το τεστ»).

```bash
tools/lessons/exam.sh <id>           # the exam stages alone, on a lesson made before
```

Only the source is an agent's work; everything after it is these scripts, which choose nothing. `video.sh` plays the
lesson on the dev stack the way a child would (`video/play.mjs`: a visible finger, the owl heard to the end, a pause
to think), and what she does is worked out from the lesson (`video/course.mjs` `plan()`): a wrong try on every third
question she can get wrong, both tries used up on one multiple choice (the answer shown), the first hard word in every
other piece, «Πιο απλά» in the others. It plays the path of the dev kid's switch (Παιδιά → Μαθήματα: ΔΕΠΥ or plain). It refuses while the dev stack is down or a schedule would start mid-video.

The source is the lesson as the Pi reads it plus where its pictures come from in the book (`book`: the PDF and the
chapter's pages; `pictures`: a page and a box each, or a list of boxes for pictures the book shows apart, which the
build sets side by side in that order). `build.sh` does the rest, stopping at the first problem:
`compile.mjs` writes `package/lesson.json` (with `pages`) and the list of what to cut (a source in an older format
is written forward first, so every later tool reads format 3; the work folders made before keep building), the edu-materials image cuts
the pictures and the pages, `pack.sh` checks, `voice.sh` records what is new, `pack.sh` zips.

Then a parent imports the zip: /parent → Ρυθμίσεις → Μαθήματα → «Εισαγωγή». It goes into `lessons/<id>/` on the data
volume (next to data.json; in the daily backup), the kids of its class find it on their own screen (tap her picture) → 📖 Μαθήματα, and the
parent sees each kid's progress, wrong tries and the book's questions to talk about afterwards. Importing a package
with the same id replaces the lesson; a kid's place in it starts over only if it no longer fits.

`work/` is git-ignored (and docker-ignored): the packages hold the book's text and pictures, and the repo is public.

- `pages.sh`: renders PDF pages (150 dpi) and their text, in the edu-materials image, for reading the chapter
  (a picture's box is in pixels of these).
- `figures.sh`: the chapter's pictures measured from the PDF, into `figures.json` and `figures.md` beside the pages:
  each picture's box in pixels of page-N.png (PyMuPDF; the crop box offset added, as pdftoppm draws the whole media
  box), pictures that touch as one group with their parts, drawn tables and diagrams with their text, the caption,
  and the labels printed on each (PaddleOCR, Greek, CPU; turned ±60° and ±90° when the plain pass found text, for
  slanted names) with where each sits in % of the picture. The writer copies the boxes and starts `spot` regions
  from the labels. Measured on 9 lessons: 19 of the 23 boxes the agents settled on after their checks match at
  IoU ≥ 0.9 (the rest were cut tighter on purpose, or a collage with wide gaps), and 8 of the 9 names printed on the
  maps that questions used were found, each inside its region, none misplaced. Tesseract found 3, EasyOCR has no
  Greek. About a minute a chapter; its image (lesson-figures, 2.8 GB) holds the OCR models, so a run needs no network.
- `make-many.sh <file>`: several lessons at once. Each line is one `make.sh` call as typed (`ASKED="…" <id> <pdf>
  <from> <to> <firstPrinted> "<chapter>"`, settings first; one line per id). The runs share nothing but the GPU queue
  and the rounds log: each has its own `work/<id>/` and harness run folder (settings, state, lock), so they can't
  step on each other (checked 2026-12-12: make.sh, the harness, build.sh, pages.sh, figures.sh). `JOBS=n` caps how
  many run at once. When all have ended, `voices.sh` builds those that ended done or stuck at `exam_review` (packed
  anyway; their open findings are printed for the owner), then it prints each lesson's harness line, voice line and
  open findings. Logs: `work/<id>/.make.log`, `.voice.log`, `.voice-warm.log`.
- `make.sh`: a lesson from the pages asked (`<id> <pdf> <from> <to> <firstPrinted> ["the chapter they are in"]`,
  `from`/`to` the PDF pages of the printed pages asked; `NOTES="…"` to change one; `ASKED="Ιστορία σελίδες 41–43"`,
  always set, is given to the writer and written into the source's `asked`, what the owner asked for, which every
  card lists first with the title under it: «<Subject> σελίδες a–b», «<Subject> σελίδα a» or «<Subject> κεφάλαιο N»,
  never «κεφ.»/«σελ.»; #157. A lesson made without it lists its title first, as before; set it later by hand in
  `lesson.src.json` and rebuild),
  through the harness and `recipes/make.json`. Prints `HARNESS done|stuck|blocked|error …` and where the
  writer's report and the reviewer's verdict are (`tools/harness/runs/<id>-<stamp>/h/work/`). Exit 0 done, 2 stuck,
  3 blocked, 1 the harness failed.
- `build.sh` / `compile.mjs`: the source to the zip, in one go.
- `video.sh` / `video/`: the zip played through as a video (tools/evidence records it, with its sound).
- `pack.sh` / `pack.mjs`: the schema and `lessonProblems` (the Pi's own checks), no gendered words in what the
  lesson says to the child, then the zip (lesson.json, the pictures it uses, its clips).
- `voice.sh` / `lines.mjs` / `read_aloud.py`: every title, sentence, hard word, question and prompt in the owl's
  voice (tools/help-voice: VoxCPM2, each take heard back by Whisper), kept per line, so a changed sentence alone is
  recorded again. A line under the bar is listed as `CHECK` (short ones, a name alone, often are); listen to it.
- `test/check.mjs` (run by `test/test.sh` in the build): every rule a machine can decide. A FAIL stops the build, a
  LOOK is for a person, a PEND is a new check that fails nothing until the owner promotes it (`pending(` → `check(`
  in a PR). Under each line that doesn't pass, «→» says what to do. `test/regress.mjs` checks the checks: a made-up
  lesson (our own text) passes them all, and each of its cases breaks it one way and names the check that must
  catch it. A new check adds its case; a correction that became a check keeps its case for good.
  `docker run --rm -v "$PWD":/w -w /w node:24-alpine node tools/lessons/test/regress.mjs`
- `show.sh` / `show.mjs`: the source as a page of text (pieces, every question with its answer and where the text
  says it, the two paths), for the owner's reading before any voice is recorded.
- `regions.sh`: every `spot` question's regions drawn on its picture (green: the right one), to look at.
- `guard.sh`: around a stage, `snap` remembers the checks, scripts, briefs, the format, the other lessons' sources
  and the speech rules, and `check` lists what changed and runs regress.mjs. An agent changes its lesson's source and
  nothing else; `--rules-may-grow` lets the speech rules gain pending rules only.
- `preflight.sh` (by hand, before a voice or video run): before a run spends anything, what its later steps need: the books, disk, the images, the dev
  stack (the video), a schedule about to fire, room on the GPU. FAIL stops the run at minute 0; WARN goes on. Each
  FAIL and WARN goes into `work/rounds.jsonl` with its category, so the kinds that recur show.
- `voice.sh`: one lesson's voice. The clips are a queue that workers claim one at a time (`read_aloud.py`, an
  atomic mkdir per clip), and workers are added while the GPU has room. It is shared with other projects whose
  memory moves (a training run, ComfyUI), so a reading at a worker's start is no promise: the cap learns, dropping to
  the workers still alive when one runs out of memory (its clip goes back in the queue) and rising by one after
  every 8 clips since. Before the cap, 3–4 workers started on 20 GB free ran out 60 times in one κεφ. 17 run. A take
  is judged by sound (`speech/listen.py` `phon`: «7ου» is «έβδομου»), the voice likeness only on clips of 2 s and
  more, and retakes stop when the same miss is heard the same way twice. Fails early: each worker's first 3 clips
  are a canary (all below the bar: exit 3, every worker stopped), and a worker dead of anything but memory stops the
  others. A failed run keeps what it recorded and heard. `--warm` records ahead while the text may still change.
  `speech/merge.py` puts the workers' parts together.
- `video.sh`: its canary is the first step played within 2 minutes, else it stops there with the log (exit 4).
- `voices.sh`: `build.sh` for several lessons, all started at once; their recordings take turns in the GPU queue. A
  job that dies of «CUDA out of memory» (voice.sh found no room) is queued again, 3 times; that is never reported as
  the lesson's failure. One line per lesson: signed, waits, canary, failed or nogpu.
- **The GPU queue**: `voice.sh` takes a lock (`work/.gpu.lock`) before it writes anything and holds it to its end, so
  one lesson records at a time, whoever started it (make.sh's voice ahead, `build.sh`, `voices.sh`); the others wait,
  saying so. `build.sh` also waits for its lesson's voice ahead (`work/<id>/.voice-warm.pid`) before its own.
- `signoff.sh`: `page` makes the sign-off page in `work/.signoff/`; `apply <verdicts.json>` puts the owner's answers
  in the registry and says which lessons are signed (zipped) and which wait.
- `stage.sh`: a stage's duration into `work/rounds.jsonl` as step `stage:<name>`, beside the voice and sign-off
  lines (`node tools/lessons/speech/rounds.mjs` shows the rounds).
- `speech/`: what the owl says for what the screen shows (`rules.json`: patterns, signed off by the owner for this
  voice), every clip listened to word by word, the sign-off page, and the gate at the end of `build.sh` that
  refuses a name, term or number the owner hasn't heard (other words Whisper heard otherwise pass unheard since
  2026-12-12; `SPEECH_GATE=all` asks about every word). See its README.
