# Where a lesson package spends its money and time

Measured on 2026-12-12 over **every lesson made so far**: 2026-11-25, when the lessons began, to 2026-12-12. This
is read-only: nothing was changed. Every saving below is first capped from the measured numbers.

## Sources

- **The harness runs**, `tools/harness/runs/`, 55 folders:
  - 25 named `<lesson>-<stamp>` are lesson runs (from 2026-11-28).
  - 30 named by UUID are **the harness's own self-tests**, from 11-28 and 11-29 (recipes `recipes/toy.json` and
    `recipes/test/*.json`: idle, hang, silent, malformed, blocked, always_fail, review_fail, escape, turns). They cost
    $0.07 together and are left out from here on.
- **The main session** (`44357011…`, 2026-11-25 to now, 100 MB, with its subagents). It is the one interactive
  session of the whole lesson history. Lessons were made by hand in it through the lesson-package skill, it ran the
  speech sign-offs, and it drove the harness. Two gaps: 11-27 has no messages in it (videos and zips dated 11-27
  exist), and it was compacted several times. Its totals are a floor.
- **90 headless sessions from 11-28/29** that aren't harness runs. They are the workflow era, «a lesson is made in
  one workflow run» (commit of 11-28), mostly writing istoria-e-17 (variants -f, -j); $15.6.
- **`tools/lessons/work/rounds.jsonl`**: voice timings, the 11-28 workflow stages, and the speech sign-off rounds
  (`review`, `apply`).
- **`tools/lessons/work/requests.md`** and the run recipes' `NOTES`, for the remakes.

**Method.** Every assistant message carries its tokens and a time. The prices were fitted from the harness runs'
`modelUsage`, with a worst error of $0.0002 a run. Per million tokens: output $20, cache read $0.20, 5-minute cache
write $5, 1-hour cache write $8. Almost every message is from Opus; the few Sonnet, Haiku and Fable ones are priced
as Opus.

A harness message goes to the stage the run was in at that moment. A main-session message goes to the kind of work
its tool call touched:
- *work*: `tools/lessons/work/<id>`;
- *speech*: `tools/lessons/speech`, sign-off;
- *voice*: `voice.sh`, `read_aloud`;
- *supervising*: `make.sh`, the run folders;
- *tooling*: the pipeline's own code, briefs and skills, and the app's lesson screens.

A message with no tool call takes the kind of its nearest tagged neighbour, within 6 messages. That makes the
split by kind approximate; the totals are exact. This study's own cost (about $4.3) is taken out of 12-12. The
scripts are in the session scratchpad (`sessions.py`, `perlesson.py`, `stages.py`), not committed.

## All-time totals

| | $ | what |
|---|---|---|
| Harness lesson runs (25) | 105.85 | 299 min of wall time |
| Main session, making lessons | ~128 | work 60, speech sign-off 28, voice 26, supervising the harness 14 |
| Headless workflow era (11-28/29) | 15.6 | istoria-e-17 variants |
| **Making lessons, all** | **~249** | **19 lessons delivered: ~$13 a lesson** |
| Building the pipeline (tooling) | ~103 | skills, checks, harness, speech, exam: not per lesson; mostly 11-25 to 12-05 |
| GPU voice | — | 222 min over 28 runs |

The 19 lessons: fysika-e-40-41, -42-45, -46, -47, -48-50; geografia-e-13, -15, -16, -26; istoria-e-14, -15, -16, -17;
istoria-g-41-43, -45-46; kpa-e-a4, -46, -49-50; thriskeftika-e-55.

## The trend

| Days | Way of making | New lessons | $ making | $ a new lesson | Notes |
|---|---|---|---|---|---|
| 11-25 – 11-27 | by hand, main session | 7 | ≥ 31 | ≥ 4.4 (11-27 missing) | built alongside the pipeline (+$27 tooling) |
| 11-28 – 11-29 | workflow, then the first harness runs | 1 (istoria-e-17) | 71 | 71 | 4 workflow makes of ~19 min each; first sign-offs of 7 lessons |
| 11-30 | harness + exam | 1 (+2 exams added) | 30 | 30 | fysika-e-42-45 made twice |
| 12-03 | harness | 0 | 19 | — | istoria-e-16 remade 3 times |
| 12-05 | harness | 3 | 39 | 12.9 | sign-off and voice rounds in the main session |
| 12-07 | harness | 1 | 8 | 7.8 | fysika-e-46: 2 runs blocked by checks that didn't fit one page |
| 12-09 | harness | 1 | 13 | 12.8 | remade once on the owner's notes |
| 12-10 | harness | 1 | 9 | 9.3 | |
| 12-12 | harness, serial, no speech sign-off | 5 | 34 | 6.7 | 4 of 5 stuck at exam_review |

The cost of a lesson has fallen from ~$13–30 to ~$7. The main session's share fell most: at 12-05 it still spent
about $6 a lesson on hand fixes, sign-off and voice; on 12-12 about $1.2. What is left is the harness itself, and
in it the exam.

## The harness, per stage, over all 25 runs

| Stage | $ | share | min | share |
|---|---|---|---|---|
| write | 30.24 | 29% | 84.9 | 28% |
| review (lesson) | 21.48 | 20% | 52.2 | 17% |
| fix (lesson) | 3.66 | 3% | 9.8 | 3% |
| exam_write | 21.02 | 20% | 75.2 | 25% |
| exam_review | 24.50 | 23% | 65.2 | 22% |
| exam_fix | 4.95 | 5% | 11.9 | 4% |
| **Total** | **105.85** | | **299.2** | |

Inside those totals:
- The exam loop after its first review cost **$21.75 and 57 min** (21%).
- The lesson loop after its first review cost **$16.59 and 43 min**. It converges and finds real faults.
- The retries after a failed build cost **$10.28 and 28 min** (10%).
- The build checks themselves take 3–4 s each.

### Runs and how they ended

| Ended | Runs | $ |
|---|---|---|
| done | 11 | 47.4 |
| stuck (review still blocking after 3 rounds) | 9 | 48.8 |
| blocked (the writer stopped) | 4 | 5.4 |
| aborted | 1 | 2.6 |

Since exam stages joined the recipe, 8 of the 11 runs with an exam bank reached the 4th exam review and ended stuck.

## Remakes: what they cost and why

| Lesson | Made | Wasted | Why |
|---|---|---|---|
| istoria-e-16 | by hand 11-26, exam 11-30, 3 runs 12-03 | 2 runs, $9.36, + 2 voice runs | the writer dropped book sentences to fit «a piece is 2–4 sentences»; the owner: «we don't lose content» |
| fysika-e-42-45 | 2 runs 11-30 | 1 run, $5.51 | the same: the owner, «a bit over budget is fine», keep the sentence it dropped |
| istoria-g-45-46 | 2 runs 12-09 | 1 run, $5.10 | the writer left out a source box (the brief: «a source is a piece only if short»); the owner wanted it |
| fysika-e-46 | 3 runs 12-07 | 2 runs, $2.52 | checks that a single page can't meet (a talk question, 25 exam facts); both rules since follow the pages |
| istoria-e-17 | workflow 11-28 ×4, harness -j, exam ×2, remake 12-12 | exam runs $2.89 (a code bug, then a script FAIL the exam stage may not touch); workflow $15.6 | the 12-12 remake was asked as «κεφ. 17»; its reason isn't recorded |
| geografia-e-15 | 2 runs 12-05 | 1 run, $2.59 | the first run aborted |

**Remakes and blocked runs: about $28 of the $106 of harness (26%)**, plus their voice runs (istoria-e-16: 4 voice
runs, 27 min; istoria-e-17: 4, 44 min), plus the owner's reading and notes for each.

The biggest cause, about $20 and three remakes, is **a rule the owner gave that the brief doesn't hold**. The owner
said «we don't lose content; over budget is fine», and it is in the agents' memory
(`feedback-lessons-keep-content`). source.md doesn't say it. Worse, the build's FAIL «pieces of 2–4 sentences, at
most ~70 words» pushes the writer to drop a sentence rather than split a piece (it failed 5 times in all runs). The
main session now reruns with NOTES whenever a report shows a dropped sentence, so the remake is built into the way
of working.

## The speech sign-off

- **Agent cost**: $28 in the main session (rounds, building the page, applying verdicts), most of it from 11-28 to
  12-10. Plus the GPU re-recording of respelled words: fysika-e-47 recorded 56 of its 93 clips again after a
  sign-off.
- **Owner's time**: 8 rounds since 11-30, 119 cards, and the page open for 8.4 h in all from publishing to applying.
  That is wall time, not active time. The 11-28 workflow sign-offs add 55 min.
- **What it found**: 94 of 110 answered cards were «sounds right» (85%). The other 16 were respellings, each one
  more round. On 12-07 a backlog of 15 lessons came to one 67-card page.
- **The owner's verdict, 12-12**: «skip speech proofing and limit only to the most unusual stuff. Most of the time
  I'm saying OK there, so it has been a waste.» Today's five went out with `SPEECH_GATE=lenient` (nothing blocks).
  Earlier (11-28): «it's huge, it doesn't highlight the part of the text that's relevant, I end up reading too
  much».

## The owner's own time

It can't be measured as active time; these are counts and upper bounds:
- about 45 of the owner's messages in the main session are about lessons, most of them 11-25 to 11-30 (designing);
- 3 remakes that needed the owner's notes;
- the sign-off pages, above (8.4 h open);
- each run's report to read: «choices for the owner», and the remainder.

Two things in the transcript cost the owner most:
- a report with a dropped sentence leads to a remake;
- a stuck run leads to a decision on findings the loop couldn't close.

The owner's standing instructions (12-12): be economical with tokens, fewer iterations, and make lessons
**serially**, «so that if we run out we at least get some out».

## What the agents keep tripping on (all runs)

- **The 4-sentence and 70-word piece limit against keep-content** (above): FAILs, then drops, then remakes.
- **«A true true-false is not its piece's sentence word for word»**: 15 FAILs in all runs, every run on 12-12. The
  brief doesn't say the check also compares the sentence's «Πιο απλά» version, nor that it fails at 80% of the
  content words shared.
- Other repeated FAILs:
  - «at most one question about a number», 5 times;
  - «no piece opens on a verb with no subject», 4 times;
  - «the questions to talk about are the book's», 4 times.
- **Reading the checks' code** (build.sh, test.sh, check.mjs) to learn a threshold that only the code states.
- **Agent in a work stage**: it is denied in nearly every run, and the recipe lists the tool anyway.
- **Absolute words**: the lesson's rules ban «Μόνο/Ποτέ/Καθόλου» in wrong options. exam-critique.md doesn't ban
  them, and an exam reviewer asked for «Μόνο» on three wrong answers.
- **The exam bank's form**: 41 of 119 exam findings are a right answer that gives itself away by form (the only
  article, plural, date, «Με…», the longest). 4 more are a fact whose sentence doesn't hold what is asked. No
  build check looks for either.
- **Above the minimum**: banks of 22–26 facts where 15–18 were needed (22% more to write and review).

## Why the exam loop gets stuck

Every fresh exam reviewer reads a bank of 250–425 strings and reports the 1–5 it happens to dwell on. The count per
round doesn't fall (5, 3, 3, 1 / 3, 4, 1, 3 / 3, 3, 1, 5), and the faults are new ones, not the old ones left
standing. So more fresh rounds find more, and three rounds can't reach zero on a bank this size. The only bank of
12-12 that passed was the smallest (251 strings, one page).

## Candidates, re-ranked over all lessons

Each cap is what the thing cost over all 19 lessons; the expected saving going forward is per lesson. Rate today:
about $7 and 13 min of harness a lesson, plus about 11 min of voice.

### 1. Put «keep the book's content» in the brief, and settle the piece limit — cap ~$20 + 3 remakes so far; ~$1.7 a lesson going forward

**Cap.** Three remakes for dropped sentences cost $19.97 of harness, 2+ voice runs and the owner's notes. In the
harness era, 3 of 12 lessons needed one.

**Change.**
- source.md: «Never leave out a sentence of the main text to fit a piece's size: split the idea over two pieces, or
  go over the limit and say so in the report». Also the owner's rule on source boxes, as a choice put to them up
  front, not after the fact.
- The FAIL «pieces of 2–4 sentences, at most ~70 words» works against that rule. That is **the owner's decision**:
  keep the FAIL and let the writer split (the brief then says how), or make the limit a LOOK when the alternative
  is dropping a book sentence. It isn't loosening to pass: it is the owner's own rule winning over a guideline.

**Risk.** Longer pieces are harder for her, which the 70 words were for. Splitting keeps the size.

### 2. The exam loop: one exhaustive read, then check only what changed — cap $21.75 and 57 min so far; ~$1 and 2.5 min a lesson

**Cap.** Everything after the first exam review, over all runs. It ends stuck 8 times in 11.

**Change.**
- exam-critique.md: go fact by fact through every string, and list every finding.
- Rounds 2 and later get the previous findings and the diff of `exam`. They check that the fixes are right and that
  the changed strings bring nothing new.
- Should-fix still blocks: nothing is loosened.

**Risk.** A fault the first read missed, in a string nobody changed, isn't looked for again. Fresh rounds today are
a sample, not a sweep, so they don't cover it either.

### 3. Speech sign-off by exception — cap $28 of agent cost plus ~9 h of the owner's open pages; most of it already stopped by «lenient»

**Cap.** All the sign-off cost so far. 85% of the cards were «right».

**Change.** Not «lenient for good» (nothing blocks, and a wrong name goes to the kids), but a gate that asks only
about:
- a new rule;
- an odd word in a name or a term (the `glossary`, capitalised words), the kind Whisper got wrong («Ταΰγετος»);
- each card shown with only its sentence, as the owner asked on 11-28.

Kinds the owner has said «right» to N times are approved for the voice. This needs the owner's word: it changes a
gate they set up.

**Risk.** A mispronounced common word goes out unheard. That is the owner's measured trade-off: 85% were fine.

### 4. Answer-form checks in the build, and the bank at its minimum — about one exam round a lesson (~$0.6, 1.5 min), part of 2's cap

- **The checks.** Add to `examProblems` (with `content`, so the Pi's import is unchanged), first as pending and then
  promoted by the owner like the other checks:
  - a right wording whose first word, digits, article or length no wrong one shares;
  - absolute words in wrong answers and falsehoods;
  - a blank's answer that its fact's sentence doesn't hold;
  - as a LOOK only, a wrong answer with no word from the lesson's text.
- **The bank at its minimum.** exam.md: «write the minimum the build asks and at most 2 more». Today's banks were
  22% over the minimum; cutting that saves ~$1 a day of exam_write.
- **Risk.** The checks tighten, they don't loosen. A shape check may push the writer to odd uniform wordings,
  which is why it starts as pending.

### 5. Say the checks' thresholds in the brief — cap $10.28 and 28 min so far; ~$0.4 and 1 min a lesson

**Change.** In source.md, one line each:
- the true-false word-for-word rule, against the sentence and its «Πιο απλά», at 4 of 5 content words;
- one number question per path;
- a piece opening on a verb with no subject;
- talk questions only from the book.

Also take Agent out of the work stages' tools.

**Risk.** None: the checks stay as they are.

### 6. Voice: no out-of-memory restarts, and recorded while the exam is written — 57 min of GPU so far; 12–30 min of wall a lesson day

- **Restarts.** 48 out-of-memory restarts across the big voice runs: 145 min where the best observed rate (6.4 s a
  clip at 3 workers) gives 88. Change: don't raise voice.sh's cap past the count that last ran out of memory.
- **Overlap.** The voice reads only the lesson, never the exam (lines.mjs has no exam). So it can start when the
  lesson review passes and run under exam_write and the exam loop: today that would hide 34 min. It can also run
  while the next lesson's harness runs. That keeps the harness serial, as the owner asked, and uses no tokens.
- **Risk.** None to quality.
- **Revised from the first draft.** The first draft proposed running the harnesses side by side. The owner asked
  for serial runs so a token shortfall still leaves finished lessons, so that part is dropped.

### 7. Smaller ones

- **Lesson loop: re-check only what changed.** Rounds 2–3 cost $16.59 so far and converge. Half of it might be
  saved, but they find real faults: low priority.
- **The main session's 1-hour cache**: $8 a million instead of $5 for the 5-minute one. If the CLI lets the
  harness choose, about 8% of harness cost; I found no setting for it.
- **Checks that a small request can't meet** (talk, 25 facts): $5.4 of blocked runs, already fixed (both follow the
  pages now). Keep doing that: a minimum is per page, never per chapter.

### Not worth it

- Caching the page text, or slimmer reviewer inputs: under $0.5 a day.
- A cheaper model or lower effort for the fix stages: they cost $8.6 in all.
- Fewer build checks: they cost seconds.

## Rank

| | Change | Cost so far (cap) | Going forward |
|---|---|---|---|
| 1 | keep-content in the brief; the owner settles the piece limit | $20, 3 remakes, the owner's notes | ~$1.7 a lesson, fewer remakes |
| 2 | exam loop: exhaustive read, then check only what changed | $21.75, 57 min | ~$1, 2.5 min a lesson; «done» instead of «stuck» |
| 3 | speech sign-off by exception | $28, ~9 h of the owner's pages | mostly the owner's time |
| 4 | form checks for the exam bank; bank at its minimum | part of 2 | ~$0.6–0.8 a lesson |
| 5 | thresholds in the brief | $10.28, 28 min | ~$0.4, 1 min a lesson |
| 6 | voice: no restarts; record under the exam stages | 57 min of GPU | 12–30 min of wall a lesson day, no tokens |

## Appendix: the five runs of 2026-12-12 in detail

| Run | $ | min | Lesson reviews (findings) | Exam reviews (findings) | End |
|---|---|---|---|---|---|
| fysika-e-48-50 | 7.56 | 21.2 | 2, 2, 0 | 5, 3, 3, 1 | stuck |
| thriskeftika-e-55 | 3.15 | 9.5 | 0 | 1, 1, 0 | done |
| istoria-e-17 | 5.79 | 16.6 | 0 | 3, 1, 3, 2 | stuck |
| kpa-e-49-50 | 5.04 | 13.9 | 3, 0 | 3, 4, 1, 3 | stuck |
| geografia-e-16 | 6.20 | 17.6 | 3, 1, 0 | 3, 3, 1, 5 | stuck |

| Stage | $ | min | the money |
|---|---|---|---|
| write | 6.59 | 18.5 | 1-hour cache writes $3.25, output $2.74 |
| review | 3.98 | 9.5 | reviewer subagents $3.36 |
| fix | 1.47 | 3.8 | |
| exam_write | 5.17 | 19.8 | output $3.15 (27–37k tokens a run) |
| exam_review | 8.42 | 22.0 | 19 fresh reviewers, ~$0.30 each |
| exam_fix | 2.11 | 5.1 | |

Voice that day: fysika-e-48-50 1383 s (12 out-of-memory restarts), kpa-e-49-50 871 s (7), geografia-e-16 654 s
(5). The other two had their clips from before.

## Decided (the owner, 2026-12-12)

- 1: the piece-size FAIL stays; the idea is split over two pieces, never a main-text sentence left out to fit; over
  the words only for one book sentence that can't be split, a piece of its own, said in the report (check.mjs,
  source.md).
- 2: the exam's first reading is a full sweep; later rounds get its findings and the diff of `exam` and check only
  those (the harness's `recheck_brief`, `exam-diff.py`); should-fix still blocks. The giveaway forms and absolute
  words are named in exam-critique.md. The form checks of candidate 4 were not built.
- 3: the speech gate asks only about names, terms, numbers and new rules (`speech/asks.mjs`); `SPEECH_GATE=all`
  asks about everything; «lenient» is gone.
- 4: the bank at its minimum, at most 2 more.
- 5: the thresholds in source.md «What the build counts»; the work stages are told they have no subagents.
- 6: lessons are made side by side by default (`make-many.sh`; serial only when the owner says limits are near),
  reversing the serial instruction above; one GPU queue (voice.sh's lock), the voice started when the lesson's
  review passes.
- 7: a run stuck at exam_review is packed; its open findings go to the owner.
