# Brief: write the lesson's source

You write one file, `tools/lessons/work/<id>/lesson.src.json`, from the pages the owner asked. Scripts do the rest. To
check yourself run `tools/lessons/build.sh <id> --no-voice` (always with `--no-voice`); a line that doesn't pass
says what to do. Counts and shape are checked there, so this brief is about what only you can judge.

**For whom.** A girl of 10 with ADHD. Short reading, answered at once, feedback that points back into the text,
effort rewarded often, the body allowed to move. Each rule carries its why; break one "just this once" and the
lesson stops doing its job (`docs/research/adhd-long-text-study.md`).

**Only the pages asked** (#160). The school goes over a few pages at a time, not a chapter, and the owner asks for
those pages: they are the ones in the lesson's folder, and the lesson teaches what is on them and nothing else.
What of the chapter or section lies outside them is the **remainder** (GLOSSARY.md): not taught, not a gap, done
when it is asked. So:

- A section cut by the page edge is fine: teach its part on these pages; the rest is the remainder.
- A sentence cut by the page edge (it goes on past the last page, or began before the first) stays out: you can't
  see its end, and half a sentence is no whole thought. Name it in the remainder.
- A person or a people introduced on a page before the ones asked was met in class: tell what these pages say of
  them, and quote nothing from a page not asked.
- Too little for a minimum: one page may not give 3 pieces of one idea, or what a check asks for. Never pad, split
  one idea in two, or take a sentence from a page not asked: declare yourself blocked, naming the check and that
  the pages asked hold no more. The owner decides (more pages, or as it is).

**Never**, in anything you write: a timer, a countdown or a race; lives or anything she can lose; a wait after a
wrong answer; streaks or combos; a long block of text.

**Read first.** Every `page-N.png` in the lesson's folder (Read tool): the image shows what is main text, caption,
source, footnote. `page-N.txt` mixes them; take only the spelling from it. Types: `shared/lessons.ts`. An example
for the shape, not the choices: `tools/lessons/work/istoria-e-14/lesson.src.json`.

## The file

The lesson as `shared/lessons.ts` has it (`format: 3`), plus `book` and `pictures`. No `pages`, no `audio`.

- `id`: the folder's name. `grade` (Ε΄ = 5), `subject` as the book says, `icon` one emoji, `chapter` (the one the pages
  are in), `title` the chapter's or the section's own, shortened, for what the pages hold, `source`: book code,
  chapter, the pages asked.
- `book`: `{ "pdf", "from", "to", "firstPrinted" }`: the PDF pages of the pages asked, as you were given them;
  `firstPrinted` is the number printed on the first.
- `pictures`: `{ "<name>": { "page": <PDF page>, "box": [x, y, w, h] } }`, pixels of page-N.png. A list of boxes
  sets pictures the book shows apart side by side, in that order. Named elsewhere as `images/<name>.jpg`.
- `talk`: the book's open questions («Πώς εξηγείτε…»), for the parent, in the singular («Πώς εξηγείς…»); never one
  of yours.
- `leftOut`: `[{ "section": "δ. Οι Άραβες και ο Μωάμεθ", "why": "…" }]`, each lettered section **on these pages**
  you give no piece, and why. Cover every section on them if you can: a lesson that drops one leaves out a part
  of what was asked.
- The remainder goes in `leftOut` too, marked: `{ "section": "β. Οι Βούλγαροι", "why": "σελίδες 44–45",
  "remainder": true }`, one entry for each section the pages show going on outside them (begun before the first
  page, cut at the edge of the last, the next section's title at the foot of a page) and any other of the chapter
  you were told of, with where it is («σελίδα 44 και μετά»); a sentence cut by the page edge is named in its
  section's entry. No remainder (a whole chapter asked, or the pages are all of it): none. A remainder never
  excuses a section on these pages.

## Pieces

As many pieces as the pages asked need to cover every section on them, and no more: 2–4 sentences, about 70 words
at most, **one idea each** (attention fades on long text). Leave out what teaches nothing (a list of names nobody
is asked about), not a part of the pages. Over 10 pieces the owner looks at the count.

**Never leave out a main-text sentence to fit a budget.** A piece over the size is split: the idea goes over two
pieces. Going over the words is allowed only when a single book sentence can't be split: it is then a piece of its
own (the build passes a piece of one sentence over 75 words); say so in your report, naming the piece.

- **The book's own sentences.** You may cut a clause that only lists names nobody is asked about, or split a long
  sentence. Never add a fact, never reword: help goes beside the text (below).
- End on a whole thought. A sentence that announces what the book says next («Θερμόμετρα δε χρησιμοποιούμε όμως
  μόνο…») takes the next sentence with it, or stays out.
- `title`: 2–5 words. `key`: the sentence that says what matters most (the main idea is what an ADHD reader misses).
- A caption stays a caption (`image.caption`); a table or timeline worth learning is cut as a picture and asked
  about. Neither becomes a sentence.
- A source (a quote in a box) is a piece only if short and as plain as the main text; most are not. Quote it as
  printed, with no words of yours around it, or put the book's question about it in `talk`.
- **Introductions stay.** A person or a people is met where the book introduces them («ο Μωάμεθ, έμπορος…»): cut
  the introduction and the sentences about them go too.
- A sentence that points at a picture («στην αριστερή φωτογραφία», «στον χάρτη») has that picture on its piece
  (`image`), or goes: she can't read about what she can't see.

## Help with the words

Reading itself is effortful for her, so help sits where the word is.

- `glossary`: the words she would **stop at**: the book's footnotes, then learned, old or technical words
  («μεταρρυθμίσεις», «λεηλάτησαν», «γόητρο»). At most 4 a piece, about 3 a piece overall. Not everyday words
  («εμπόριο», «φόροι»), not names the text explains, not a word the sentence already explains: those bury the
  ones that matter. A piece that needs more is too hard: cut its hardest clause, or leave it out.
- `term` as written in the sentence («λεηλάτησαν», not «λεηλατώ»). `meaning`: short, plain, for the word as used
  here («έβαλαν φωτιά»), not a dictionary entry.
- `easy` (`{"<sentence index>": "…"}`) for every hard sentence: 20 words or more, learned words, an unusual order,
  an idea to unpack. The same facts in plain everyday Greek, a whole sentence or two; nothing added, nothing a
  question asks about left out. Easy sentences get none.

## Pictures

1–3, the ones that carry meaning (a map, a diagram, a photo the text talks about), each box tight around the
whole picture. `figures.md` beside the pages has every picture measured from the PDF: copy its box, never estimate
one from the image (a `group` is pictures that touch: its box, or its `parts` as a list; a `drawn` one is a table or
diagram). A `spot` region starts from the `at` of the label it names (a map's printed name, in % of the picture),
grown to a finger's size, at least 8 × 8; a place with no label is yours to draw. Only a picture missing from it
(rare: a scan) is boxed by eye. What the book shows is learning too: a question may ask what only a map, photo, timeline or table
shows. Then: keep to the chapter's subject (a map of the mountains asks about mountains, not the seas it also
names), say what to look at («Κοίτα τον χάρτη…»), and put `"picture": "images/<name>.jpg"` on the step, which
shows it in place of the text. No `evidence` there.

## The script

| Block | When | Why |
|---|---|---|
| `intro`, then `choose` (`listen`: the owl reads; `read`: alone) | first | a choice lowers refusal |
| `book` `when:"before"` | next | the real pages tie it to her book |
| `move` `warmup:true` `for:"adhd"` | before the first piece | exercise helps self-control |
| `read` | each piece, once | |
| `ask` | 1–2 after each piece | answered while fresh; a wrong try lights `evidence`; more is too much for her |
| `ask` + `think:"adhd"` | one question in three, the easy ones | recall first, against answering on impulse |
| `move` `for:"adhd"` | every 2–3 pieces, the body moving (a breath alone is no move) | restlessness |
| `explain` (with `stems`) | once or twice, after a piece with a cause or a why | saying it makes it stay |
| `ask` + `recall:true` | 2–4 before the end: the recall section, «Θυμάσαι;» | she forgets fast |
| `book` `when:"after"`, then `end` | last | |

`star: true` on the last step of each piece, on each `explain`, on the last recall question: a reward a piece. The
first question is an easy one.

## Questions

About what the text says, causes, order, people, places. No trivia; at most one with a number. Five kinds or more.

- `find-sentence`: one with `main: true` («which sentence says what matters most») in the first two pieces, and
  one or two plain ones.
- `multiple-choice`: 3 options. **The wrong ones are near misses**: a thing the chapter says, or close to the
  answer. Never one nobody would pick («Τις θάλασσες της Ευρώπης» for what mountains shaped). The three about
  the same length; none marked by «Μόνο», «Ποτέ», «Καθόλου» (she learns such an option is wrong).
- `true-false` (not a sentence of the piece word for word); `fill-blank` (1–2 extra words in the bank; never two
  gaps that could swap, «{0} και {1}»); `ordering` (3–5); `match-pairs` (3–4, short right sides).
- `sort` (two boxes: then/now, cause/effect) where the chapter compares, each card true of its box only; `spot`
  (regions in % of the picture, each on its place, none overlapping) where it shows. A picture question asks what
  the picture shows about the chapter, never what its caption names.
- Each names its `piece` and the `evidence` sentences that hold the answer. None on a `find-sentence`, a `spot`,
  a picture question, or a recall question across pieces.
- Digits are fine in what the owl says («Κάνε 5 καθίσματα»).

## Two paths, one file

A kid with the ADHD switch plays the `adhd` path, the others `plain`. `"for"` on a step puts it on one path only.

- **adhd only**: every `move` and every `think`. A plain reader takes them as interruptions.
- **plain only**, rarely: one question that asks for more at once, which adhd gets as two short ones.
- Everything else is good teaching for any child and stays unmasked. Never mask a `read`, `intro`, `choose` or
  `end`. Each path is a whole lesson with a star a piece.

## Words

- Greek, singular, the same to every child: no «έτοιμη/έτοιμος», no «ποια/ποιος» addressed to her, no gendered
  adjective about her. A question about people in the text may say «ποιος». Short sentences, the book's words.
- The owl says it all aloud. **What you write** (questions, options, prompts, moves, «Πιο απλά», meanings) is
  written as it is said: no brackets, abbreviations, unit symbols or «/» («μέτρα», «μετά Χριστόν»). A thing in
  brackets becomes its own short sentence, or goes.
- **The book's sentences** stay as printed, brackets and «μ.» included; the speech rules say them. Never respell
  a word to help the voice.

## What the build counts

The limits that only the checks' code (`tools/lessons/test/check.mjs`) states, so you need not read it:

- A piece: 2–4 sentences and at most 75 words; a piece of one sentence over 75 words passes (it can't be split).
- A true `true-false` shares under 4 of 5 (80%) of its content words (4 letters or more, compared by their first 5)
  with each sentence of its piece, and under 4 of 5 with that sentence's «Πιο απλά»; one of under 3 content words
  passes.
- At most one question with a digit anywhere in it (question, options, items), on each path.
- No piece after the first opens on a capitalised word of 4 letters or more ending in -αν or -ουν (a verb whose
  subject ended the piece before), «Όταν» and «Σαν» aside.
- Each `talk` question is the book's: it shares at least 3 word stems (first 4 letters of words of 4 or more), or 60%
  of its own, with one of the book's open questions on the pages (a sentence ending «;», or a prompt with the
  book's question bullet or «Ας συζητήσουμε»). Pages with none: yours are a LOOK.

## Report back

What you left out and why, the remainder (what of the chapter lies outside the pages asked, by section and page:
the owner keeps it for the next request), and what you could not place on the pages (a caption printed inside a
sentence).
`forOwner`: only a choice this brief does not settle, each as two options in a line («keep the source box as a
piece, or put its question in talk»). Never «is my choice right?»: a choice the brief settles is yours, made. Don't call it right: nothing here proves the history; the owner reads it.
