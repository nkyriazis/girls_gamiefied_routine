// Checks a built lesson against every rule a machine can decide (the rules a person or an agent must judge are the
// briefs in .claude/skills/lesson-package/briefs/; which rule lives where: its MAP.md), beyond what the Pi's own
// checks (pack) refuse: the shape of the script, the book's own words, help where the words are hard, a varied set
// of questions. With a case file, also what a person expected of that chapter before it was made.
//   node tools/lessons/test/check.mjs <work dir> [case.json]       (run by test.sh)
// The case file: { book: {from, to, firstPrinted}, hardWords: [...], minHardWords, types: [...] (question types that
// must appear), picturesFrom: [PDF pages a picture must come from] }. Prints one line per check; exits 1 on a FAIL.
//
// Three kinds of check. `check`: a FAIL stops the build. `check(…, true)`: a LOOK, for a person to judge. `pending`:
// a new check that fails nothing yet (PEND); the owner promotes it to `check` in a PR, once its findings are real.
// Each check has its why in the comment above it, and `how(…)` after it: what to do, printed under a line that
// doesn't pass, so whoever fixes the lesson needs nothing else.
// Guardrails (the skill, «Guardrails»): never loosen, skip or delete a check to make a lesson pass; fix the lesson
// or tell the owner. A check that changes keeps its cases in regress.mjs passing, and a new one adds its own there.
import fs from 'node:fs';
import path from 'node:path';

// The checks as a function, for the build (below, as a script) and for the lesson-authoring server, which checks a
// lesson as it is written. Input: the source, the lesson as the Pi reads it, the pages' text, the work dir (for
// figures.json and its name), and a case's expectations. Returns one result per check: {name, ok, detail, look?, pending?, how?}.
export function runChecks({ dir, src, lesson, pageText, expect = {} }) {
const results = [];
// A LOOK is for a person to judge (it may be the PDF's layout, not the lesson); it doesn't fail the build
const check = (name, ok, detail = '', look = false) => results.push({ name, ok, detail, look });
// Not enforced until the owner promotes it
const pending = (name, ok, detail = '') => results.push({ name, ok, detail, pending: true });
// What to do about the check just made, when it doesn't pass
const how = text => { results.at(-1).how = text; };

// The book's text, the way the sentences may quote it: hyphenated line ends joined, bullets and spacing flattened
const norm = t => t.normalize('NFC').replace(/-\s*\n\s*/g, '').replace(/(\p{L})-\s+(\p{Ll})/gu, '$1$2').replace(/[•W]\s/g, ' ').replace(/[’'`]/g, '’')
  .replace(/[«»"“”]/g, '"').replace(/\s+/g, ' ').toLowerCase();
const book = norm(pageText);
const words = t => norm(t).replace(/[.,;:!?·()"…—–]/g, ' ').split(' ').filter(Boolean);
const bookWords = words(pageText);
const grams = new Set(bookWords.slice(2).map((w, i) => `${bookWords[i]} ${bookWords[i + 1]} ${w}`));
function fromBook(sentence) {
  const w = words(sentence);
  if (w.length < 3) return w.every(x => book.includes(x)) ? 1 : 0;
  // A word counts as the book's when a run of three around it is in the pages; a clause cut out leaves both sides counted
  const covered = new Set();
  for (let i = 0; i + 2 < w.length; i++) if (grams.has(`${w[i]} ${w[i + 1]} ${w[i + 2]}`)) [i, i + 1, i + 2].forEach(k => covered.add(k));
  return covered.size / w.length;
}

const wc = p => p.sentences.join(' ').split(/\s+/).length;
// No cap (2026-11-28): the count follows from covering every section in pieces of one idea; a cap made the writer
// drop a section. Over 10 the owner looks; under 3 is no lesson. A lesson covers the pages asked (#160), so one page
// may hold less than 3 pieces: that is the owner's call, never a reason to pad.
check('at least 3 pieces', lesson.pieces.length >= 3, `${lesson.pieces.length}`);
how('Split a piece that holds two ideas. If the pages asked hold fewer than 3 pieces of one idea, never pad, split one idea in two or take a sentence from a page not asked: declare yourself blocked, saying the pages hold no more; the owner decides (more pages, or as it is).');
check('10 pieces or fewer (more: is each one idea, and is it all the pages asked?)', lesson.pieces.length <= 10, `${lesson.pieces.length}`, true);
how('Attention fades on long text: one idea a piece. Too few: split a piece that holds two ideas. Too many: leave out the passage that matters least (never merge into a long piece).');
// Over the size, the idea is split over two pieces, never a sentence of the main text dropped to fit (the owner,
// 2026-12-12: three remakes came from a writer dropping one). Only a single book sentence that can't be split may take
// its piece over the words: a piece of 2 sentences whose longer one is over 50 words can't be split into pieces of 2
// sentences, so it passes (the writer says so in the report).
const oneLongSentence = p => p.sentences.length === 2 && Math.max(...p.sentences.map(s => s.split(/\s+/).length)) > 50;
const long = lesson.pieces.filter(p => (wc(p) > 75 && !oneLongSentence(p)) || p.sentences.length > 4 || p.sentences.length < 2);
check('pieces of 2-4 sentences, at most ~70 words', !long.length, long.map(p => `${p.id}: ${p.sentences.length} sentences, ${wc(p)} words`).join('; '));
how("Split the idea over two pieces, at a change of idea, or cut a clause that only lists names nobody is asked about. Never leave out a sentence of the book's main text to fit, and never rewrite one to shorten it. Over the words only when a single book sentence can't be split (a piece of 2 sentences, the longer over 50 words, passes): say so in your report.");

// Each path is a lesson of its own (shared/lessons.ts LessonPath): the steps without `for`, and those for it.
// What differs: the ADHD path moves and thinks first; the plain one has neither.
const plays = (s, lessonPath) => !s.for || s.for === lessonPath;
const thinks = (s, lessonPath) => s.think === true || s.think === lessonPath;
for (const lessonPath of ['adhd', 'plain']) {
  const S = lesson.script.filter(s => plays(s, lessonPath));
  const on = `[${lessonPath}] `;
  const at = kind => S.map((s, i) => s.do === kind ? i : -1).filter(i => i >= 0);
  const reads = at('read');
  const asks = at('ask');

  // Shape
  check(on + 'intro, choose, book (before) open the lesson', S[0]?.do === 'intro' && S[1]?.do === 'choose' && S.slice(2, 4).some(s => s.do === 'book' && s.when === 'before'));
  how('The script opens intro → choose → book (when: before): choosing lowers refusal, the pages tie the lesson to her book.');
  check(on + 'book (after) right before end', S.at(-1)?.do === 'end' && S.at(-2)?.do === 'book' && S.at(-2)?.when === 'after');
  how('The script closes book (when: after) → end.');
  const between = reads.map((r, k) => S.slice(r + 1, reads[k + 1] ?? S.length).filter(s => s.do === 'ask' && !s.recall).length);
  // 1-2, not 1-3 (the owner, 2026-11-28): 27 questions for two pages was too much for her, and every step of making
  // a lesson grows with the count
  check(on + '1-2 questions after every piece', between.every(n => n >= 1 && n <= 2), between.map((n, k) => [S[reads[k]].piece, n]).filter(([, n]) => n < 1 || n > 2).map(([p, n]) => `${p}: ${n}`).join(', '));
  how('Each read is followed by 1-2 ask steps on that piece (not recall) before the next read, on this path: the answer comes at once, while the piece is fresh.');
  check(on + 'an explain', at('explain').length >= 1 && at('explain').length <= 2, `${at('explain').length}`);
  how('One or two explain steps a lesson, after a piece with a cause or a why (saying it to someone is what makes it stay).');
  const recall = asks.filter(i => S[i].recall);
  check(on + '2-4 recall questions, the last starred', recall.length >= 2 && recall.length <= 4 && S[recall.at(-1)]?.star, `${recall.length}`);
  how('End with the recall section, «Θυμάσαι;»: 2-4 ask steps with recall: true (across the lesson: she forgets fast), star: true on the last.');
  const unstarred = reads.filter((r, k) => !S.slice(r + 1, reads[k + 1] ?? recall[0] ?? S.length).some(s => s.star));
  check(on + 'a star on every piece', !unstarred.length, unstarred.map(i => S[i].piece).join(' '));
  how('star: true on the last step of each piece (its last ask, or its explain) on this path: effort is rewarded often, not only at the end.');
  const think = asks.filter(i => thinks(S[i], lessonPath)).length;
  if (lessonPath === 'adhd') {
    check(on + 'a warm-up move before the first piece', S.slice(0, reads[0]).some(s => s.do === 'move' && s.warmup));
    how('A move with warmup: true and for: "adhd" before the first read (exercise first helps self-control).');
    const gaps = [];
    let since = 0;
    for (const s of S) { if (s.do === 'read') since++; if (s.do === 'move') { if (since) gaps.push(since); since = 0; } }
    check(on + 'a move every 2-3 pieces', at('move').length >= 2 && gaps.slice(1).every(n => n <= 3) && since <= 3, `moves after ${gaps.join(',')} pieces, ${since} at the end`);
    how('A move (for: "adhd") after every 2-3 pieces: restlessness.');
    check(on + 'think-first on about one question in three', think >= Math.floor(asks.length / 5) && think <= Math.ceil(asks.length / 2), `${think} of ${asks.length}`);
    how('think: "adhd" on about one question in three, the easy ones (recall before recognition, against answering on impulse).');
  } else {
    check(on + 'no movement breaks', !at('move').length, `${at('move').length}`);
    how('Every move is for: "adhd": a plain reader takes it as an interruption.');
    check(on + 'no think-first', !think, `${think}`);
    how('think is "adhd", never true or "plain".');
  }

  // Questions
  const types = new Set(asks.map(i => S[i].question.type));
  check(on + 'at least 5 kinds of question', types.size >= 5, [...types].join(', '));
  how('Vary the question types across the lesson; sort where the chapter compares, spot where it shows.');
  const firstMain = asks.findIndex(i => S[i].question.type === 'find-sentence' && S[i].question.main);
  check(on + 'a «what matters most» find in the first two pieces', firstMain >= 0 && asks[firstMain] < (reads[2] ?? Infinity));
  how('A find-sentence with main: true after the first or second piece: the main idea is what an ADHD reader misses.');
  for (const t of expect.types ?? []) check(on + `a ${t} question`, types.has(t));
  const texts = v => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(texts) : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : [];
  const numbers = asks.filter(i => texts(S[i].question).some(t => /\d/.test(t))).length;
  check(on + 'at most one question about a number', numbers <= 1, `${numbers}`);
  how('Ask about what the text says, causes, order, people and places; at most one question with a number in it.');
}

// The book's words
const loose = [];
for (const p of lesson.pieces) p.sentences.forEach((s, k) => { const f = fromBook(s); if (f < 0.85) loose.push(`${p.id}[${k}] ${Math.round(f * 100)}%: ${s.slice(0, 60)}`); });
check('every sentence is the book\'s own (≥85% of its words in runs of the pages; a caption, table or source made into a sentence is not)', !loose.length, loose.join(' | '), true);
how("Look at the page (page-N.png). If the sentence is yours (a caption, a table or a source turned into a sentence, a rewording), put the book's own sentence back or drop it. If it is the PDF's layout (a caption printed inside the sentence), leave it and say so to the owner.");
const glossed = lesson.pieces.flatMap(p => (p.glossary ?? []).map(g => g.term.toLowerCase()));
check('hard words explained (at least one piece in two has some)', lesson.pieces.filter(p => p.glossary?.length).length * 2 >= lesson.pieces.length, `${glossed.length} terms`);
how("Gloss the words she would stop at (the book's footnotes first, then learned, old or technical words), each as it is written in the sentence.");
// Only the words she would stop at: a piece that needs more than 4 is too hard for her (cut it or leave it out), and
// glossing words she knows buries the ones she doesn't
const heavy = lesson.pieces.filter(p => (p.glossary?.length ?? 0) > 4);
check('at most 4 hard words a piece', !heavy.length, heavy.map(p => `${p.id}: ${p.glossary.length}`).join(', '));
how('Keep only the words she would stop at. A piece that truly needs more than 4 is too hard: cut its hardest clause, or leave the passage out.');
check('about 3 hard words a piece or fewer, over the lesson', glossed.length <= 3 * lesson.pieces.length, `${glossed.length} for ${lesson.pieces.length} pieces`);
how('Drop the glosses of everyday words, of names the text explains and of words whose meaning the sentence gives: they bury the words that matter.');
if (expect.hardWords) {
  const hit = expect.hardWords.filter(h => glossed.some(g => g.startsWith(h.toLowerCase().slice(0, Math.max(4, h.length - 3)))));
  check(`the expected hard words explained (${expect.minHardWords} of ${expect.hardWords.length})`, hit.length >= expect.minHardWords,
    `got ${hit.join(', ')}; missing ${expect.hardWords.filter(h => !hit.includes(h)).join(', ')}`);
}
// A sentence that points at a picture («στην αριστερή φωτογραφία», «εικόνα 13.2», «ο χάρτης») reads wrong with
// no picture beside it: a caption made into a piece, or a picture left behind
const POINTS = /φωτογραφί|εικόν(α|ες|ας)\b|χάρτ(η|ης|ες)\b|πίνακ(α|ας|ες)\b|σκίτσ/i;
const pointing = lesson.pieces.flatMap(p => p.image ? [] : p.sentences.map((s, k) => ({ p, k, s })).filter(x => POINTS.test(x.s)));
check('a sentence that points at a picture has the picture on its piece', !pointing.length, pointing.map(x => `${x.p.id}[${x.k}]: ${x.s.slice(0, 60)}`).join(' | '));
how('Cut that picture into "pictures" and put it on the piece (image), or leave the sentence out: without it she reads about something she can\'t see.');
const easy = lesson.pieces.reduce((n, p) => n + Object.keys(p.easy ?? {}).length, 0);
const longSentences = lesson.pieces.flatMap(p => p.sentences.map((s, k) => ({ p, k, n: s.split(/\s+/).length }))).filter(x => x.n >= 20);
const unhelped = longSentences.filter(x => !x.p.easy?.[x.k]);
check('every long sentence (20+ words) has «Πιο απλά»', !unhelped.length, `${easy} given; missing: ${unhelped.map(x => `${x.p.id}[${x.k}]`).join(' ')}`);
how("Add the sentence to the piece's easy, by its index: the same facts in plain everyday Greek, a whole sentence or two, nothing added and nothing left out that a question asks about.");

// What the agent writes is written the way the owl says it (the skill's «Words»): no brackets, abbreviations or unit
// symbols in it; the book's own sentences keep theirs (the speech rules say them)
const bookSentences = new Set(lesson.pieces.flatMap(p => p.sentences));
const strings = v => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
const own = [
  ...lesson.pieces.flatMap(p => [...Object.values(p.easy ?? {}), ...(p.glossary ?? []).map(g => g.meaning)]),
  ...lesson.script.flatMap(s => strings({ ...s, piece: undefined, picture: undefined, do: undefined, for: undefined, when: undefined })),
].filter(t => !bookSentences.has(t) && !/^images\//.test(t));
const UNSAID = /[()/]|\b\p{L}{1,3}\.\p{L}{1,2}\.|\d\s*(?:μ\.|χλμ|οC|°)/u;
const unsaid = own.filter(t => UNSAID.test(t));
check('your own text is written as it is said (no brackets, abbreviations or unit symbols)', !unsaid.length, unsaid.map(t => t.slice(0, 50)).join(' | '));
how("The owl says all of it aloud. Write it as it is said: «μέτρα», «μετά Χριστόν»; a thing in brackets becomes its own short sentence, or goes. (The book's own sentences keep theirs: the speech rules say them.)");

// --- Material quality (2026-11-28): what two blind judges found in κεφ. 17's lessons that a machine can decide.

// Coverage: every lettered section on the pages asked («α. Οι Σλάβοι») has a piece, or the writer says why it is out
// (`leftOut` in the source, which the owner sees): one judge's lesson dropped the Arabs, a quarter of the chapter.
// Only the pages asked are read (pages-text holds book.from-book.to), so what of the chapter lies outside them is no
// gap: it is the remainder (#160, GLOSSARY.md), named in leftOut with `remainder: true`. A remainder is off these
// pages, so it never excuses a section on them: a section here named only as a remainder still needs its piece.
const HEAD = /^([α-θ])[.΄]\s+(\p{Lu}.{2,60})$/u;
const sections = [];
for (const line of pageText.split('\n')) {
  const m = line.trim().match(HEAD);
  if (m) sections.push({ head: `${m[1]}. ${m[2]}`, text: '' });
  else if (sections.length) sections.at(-1).text += line + '\n';
}
const pieceGrams = new Set(lesson.pieces.flatMap(p => p.sentences).flatMap(t => { const w = words(t); return w.slice(2).map((x, i) => `${w[i]} ${w[i + 1]} ${x}`); }));
const remainder = (src.leftOut ?? []).filter(x => x?.remainder === true);
const named = (src.leftOut ?? []).filter(x => x?.remainder !== true).map(x => norm(typeof x === 'string' ? x : x.section ?? '').toLowerCase());
const uncovered = sections.filter(sec => {
  const w = words(sec.text);
  const hits = w.slice(2).filter((x, i) => pieceGrams.has(`${w[i]} ${w[i + 1]} ${x}`)).length;
  return hits < 3 && !named.some(n => n && norm(sec.head).toLowerCase().includes(n.replace(/^[α-θ][.΄]\s*/, '')));
});
check('every section on the pages has a piece, or is named in leftOut', !uncovered.length, uncovered.map(x => x.head).join(' | '));
how('Give the section a piece (its main sentences), or add it to "leftOut": [{"section": "δ. Οι Άραβες και ο Μωάμεθ", "why": "…"}]: the owner decides.');
const onPurpose = (src.leftOut ?? []).filter(x => x?.remainder !== true);
if (onPurpose.length) check(`left out on purpose: ${onPurpose.map(x => x.section ?? x).join(' | ')}`, false, onPurpose.map(x => x.why ?? '').join(' | '), true);
// The remainder is said, not judged: it waits for a later request (the request log, tools/lessons/README.md)
if (remainder.length) check(`remainder, for a later request: ${remainder.map(x => `${x.section ?? ''}${x.why ? ` (${x.why})` : ''}`).join(' | ')}`, true);

// A picture's box against the one measured from the PDF (tools/lessons/figures.sh): a box the writer drew by eye
// is checked by a machine, not by a second look (the review, 2026-11-28). A LOOK: a part cut on purpose is fine.
const figPath = path.join(dir, 'figures.json');
if (fs.existsSync(figPath)) {
  const figs = JSON.parse(fs.readFileSync(figPath, 'utf8')).pages ?? {};
  const iou = (a, b) => { const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
    const i = Math.max(0, w) * Math.max(0, h); return i / (a[2] * a[3] + b[2] * b[3] - i); };
  const off = Object.entries(src.pictures ?? {}).flatMap(([name, pic]) => (Array.isArray(pic.box?.[0]) ? pic.box : [pic.box]).map(b => {
    const cands = (figs[pic.page] ?? []).flatMap(f => [f.box, ...(f.parts ?? [])]);
    const best = cands.reduce((m, c) => Math.max(m, iou(c, b)), 0);
    return best < 0.9 ? `${name} ${b.join(',')} (best measured ${Math.round(best * 100)}%)` : null;
  })).filter(Boolean);
  check('every picture\'s box is one measured from the PDF (figures.md)', !off.length, off.join(' | '), true);
  how('Copy the box from figures.md. A part of a picture cut on purpose: leave it and say so.');
}

// «μη»/«δε» take their ν before a vowel and κ π τ ξ ψ μπ ντ γκ τσ τζ: «μην μπαίνει», «δεν έχει» (the grammar's rule;
// the judges found «να μη μπαίνει» twice)
const NOT_N = /(?<![\p{L}])(μη|δε)\s+(?=[αεηιουωάέήίόύώϊϋΐΰ]|κ|π|τ|ξ|ψ|μπ|ντ|γκ)/iu;
const notN = own.filter(t => NOT_N.test(t));
check('«μην»/«δεν» before a vowel and κ π τ ξ ψ μπ ντ γκ τσ τζ', !notN.length, notN.map(t => t.slice(0, 50)).join(' | '));
how('«μην μπαίνει», «δεν έχει», «μην τους»; «μη» and «δε» only before the other consonants («μη φύγεις»).');

const asksQ = lesson.script.map((s, i) => ({ s, i, q: s.question })).filter(x => x.s.do === 'ask');
// A fill-blank checks each gap in place: «από {0} και {1}» marks «θάλασσα και στεριά», which is as right, wrong
const swappable = asksQ.filter(x => x.q.type === 'fill-blank' && /\{\d+\}\s*(?:,|και|κι|ή|μα)\s*\{\d+\}/.test(x.q.textWithGaps ?? ''));
check('no fill-blank whose gaps can swap («{0} και {1}»)', !swappable.length, swappable.map(x => `script[${x.i}]`).join(' '));
how('Leave one of the two as text and gap the other, or ask it another way.');

// The open questions for the parent are the book's (the writer added one of its own in κεφ. 17)
// The book's open questions: a sentence ending in «;», and the prompts it asks as statements, marked by its question
// bullet (W) or opening «Ας συζητήσουμε» (geografia-e-26, istoria-e-14: the fixers found the check refusing them)
const bookQs = pageText.replace(/\s*\n\s*/g, ' ').split(/(?<=[.;!])\s+/).map(t => t.trim())
  .filter(t => t.endsWith(';') || /^W\s/.test(t) || /^Ας συζητ/.test(t));
// Pages with no open question of the book's have nothing for talk (fysika-e-46, the owner 2026-12-07)
check('the book\'s questions kept for the parent (talk)', !bookQs.length || (lesson.talk ?? []).length >= 1, `${(lesson.talk ?? []).length} of the book's ${bookQs.length}`);
how("Put the book's open questions («Πώς εξηγείτε…») in talk, in the singular («Πώς εξηγείς…»).");
const stems = t => new Set(words(t).filter(w => w.length >= 4).map(w => w.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').slice(0, 4)));
const ownTalk = (lesson.talk ?? []).filter(t => { const a = stems(t); return !bookQs.some(b => { const c = stems(b); const n = [...a].filter(x => c.has(x)).length; return n >= Math.min(3, a.size) || n / Math.max(1, a.size) >= 0.6; }); });
// A book with no open questions on these pages: the writer's own are for the owner to judge (a LOOK)
check('the questions to talk about are the book\'s', !ownTalk.length, ownTalk.map(t => t.slice(0, 50)).join(' | '), !bookQs.length);
how('talk holds the book\'s own open questions (in the singular), not new ones.');

// A choice answered by its shape, not by reading: the right one far the longest, or the wrong ones flagged by an
// absolute word («Μόνο με στρατό») that a child learns is always wrong
const ABS = /^(?:μόνο|ποτέ|πάντα|καθόλου|κανένας|κανένα|καμία|όλοι|όλα|όλες)(?![\p{L}])/iu;
const shaped = asksQ.filter(x => x.q.type === 'multiple-choice').filter(x => {
  const o = x.q.options.map(String), right = o[x.q.correctIndex], wrong = o.filter((_, k) => k !== x.q.correctIndex);
  return right.length >= 1.5 * Math.max(...wrong.map(w => w.length)) || (wrong.some(w => ABS.test(w)) && !ABS.test(right));
});
check('no choice gives its answer away (the right one far the longest, or a wrong one starting «Μόνο», «Ποτέ», «Καθόλου»…)', !shaped.length, shaped.map(x => `script[${x.i}]`).join(' '));
how('Options of about the same length; a wrong one is a near miss, a thing the chapter says or close to the answer, never marked by «Μόνο», «Ποτέ», «Καθόλου».');

// --- Pending: rules of the skill a machine can decide, written down 2026-11 when the skill became briefs + checks.
// They fail nothing until the owner promotes them (pending → check).

// The build writes these two; an `audio` left in the source would carry clips that are not this lesson's
pending('the source has no pages and no audio (the build writes them)', !('pages' in src) && !('audio' in src));
how('Delete "pages" and "audio" from lesson.src.json.');
pending('the id is the folder\'s name: <subject>-<grade letter>-<printed pages or chapter>, lowercase ascii', src.id === path.basename(path.resolve(dir)) && /^[a-z]+(-[a-z0-9]+)+$/.test(src.id ?? ''), `${src.id}`);
how('e.g. istoria-g-41-43, kpa-e-46 (the printed pages asked, #160), istoria-e-14 (a whole chapter asked); the folder under work/ has the same name.');
// The ⭐ sentence is how she finds the main idea, which is what an ADHD reader misses
const keyless = lesson.pieces.filter(p => p.key === undefined);
pending('every piece marks its key sentence', !keyless.length, keyless.map(p => p.id).join(' '));
how('key: the index of the sentence that says what matters most in the piece.');
const titled = lesson.pieces.filter(p => { const n = p.title.trim().split(/\s+/).length; return n < 2 || n > 5; });
pending('piece titles of 2-5 words', !titled.length, titled.map(p => `${p.id}: ${p.title}`).join(' | '));
how('A title says what the piece is about in 2-5 words.');
// A piece ends on a whole thought: a sentence that announces what the book says next leaves her hanging
const hanging = lesson.pieces.filter(p => /[:;,]\s*$/.test(p.sentences.at(-1)));
pending('no piece ends on a sentence that announces what comes next', !hanging.length, hanging.map(p => p.id).join(' '));
how('Take the next sentence too, or neither.');
pending('a picture or more from the book, and none cut that nothing shows', (() => {
  const used = new Set([...lesson.pieces.map(p => p.image?.file), ...lesson.script.flatMap(s => [s.picture, s.question?.image])].filter(Boolean));
  const cut = Object.keys(src.pictures ?? {}).map(n => `images/${n}.jpg`);
  return cut.length >= 1 && cut.every(f => used.has(f));
})(), Object.keys(src.pictures ?? {}).join(', '));
how('Pick the 1-3 pictures that carry meaning (a map, a diagram, a photo the text talks about) and name each on a piece (image) or a question (picture, or a spot\'s image). Drop one nothing uses.');

const asksAll = lesson.script.map((s, i) => ({ s, i, q: s.question })).filter(x => x.s.do === 'ask');
const where = x => `script[${x.i}]`;
const bad = (name, list, fix) => { pending(name, !list.length, list.map(where).join(' ')); how(fix); };
// The same, enforced: a judge's finding the owner promoted (2026-11-28)
const must = (name, list, fix) => { check(name, !list.length, list.map(where).join(' ')); how(fix); };
bad('multiple choice has 3 options', asksAll.filter(x => x.q.type === 'multiple-choice' && x.q.options.length !== 3),
  'Three options, one right; the wrong ones from the same text: each a thing the chapter says or a near miss of the answer, never one nobody would pick.');
bad('a fill-blank word bank has 1-2 extra words', asksAll.filter(x => x.q.type === 'fill-blank' && ![1, 2].includes(x.q.options.length - x.q.correctAnswers.length)),
  'The bank holds the answers and 1-2 words more.');
bad('an ordering has 3-5 items', asksAll.filter(x => x.q.type === 'ordering' && (x.q.items.length < 3 || x.q.items.length > 5)), '3-5 events.');
bad('a match-pairs has 3-4 pairs', asksAll.filter(x => x.q.type === 'match-pairs' && (x.q.pairs.length < 3 || x.q.pairs.length > 4)), '3-4 pairs, short right sides.');
// Each region covers its place and none overlap, or a tap counts for the wrong place
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
bad('a spot\'s regions are inside the picture and don\'t overlap', asksAll.filter(x => x.q.type === 'spot' && (
  x.q.regions.some(r => r.x < 0 || r.y < 0 || r.w <= 0 || r.h <= 0 || r.x + r.w > 100 || r.y + r.h > 100)
  || x.q.regions.some((a, i) => x.q.regions.some((b, j) => i < j && overlap(a, b))))),
  'Regions are in % of the picture. Draw them (tools/lessons/regions.sh <id>), look, and move the boxes.');
// Working memory: a wrong try lights the sentences that hold the answer, so a question on a piece's text names them.
// None where no sentence holds it: a find-sentence, a spot, a question on a picture, a recall question across pieces.
bad('a question on a piece\'s text names its evidence', asksAll.filter(x => x.s.piece && !x.s.picture && !['find-sentence', 'spot'].includes(x.q.type) && !x.q.evidence?.length),
  'evidence: the indexes of the piece\'s sentence(s) that hold the answer.');
bad('every question names its piece (a recall question across pieces may not)', asksAll.filter(x => !x.s.piece && !x.s.recall), 'piece: the id of the piece it asks about.');
// What the book shows besides its text is learning too, but she must see it while answering and know where to look
const SHOWS = /φωτογραφί|εικόν|χάρτ|πίνακ|σκίτσ|ψηφιδωτ|διάγραμμ|σχεδιάγραμμ|γραμμή του χρόνου|χρονογραμμ|κοίτα|δες /i;
bad('a question on a picture has no evidence and says what to look at', asksAll.filter(x => x.s.picture && (x.q.evidence?.length || !SHOWS.test(x.q.question ?? x.q.prompt ?? ''))),
  'Start it with what to look at («Κοίτα τον χάρτη…», «Στη φωτογραφία…»); no evidence (no sentence holds the answer).');
bad('a star on every explain', lesson.script.map((s, i) => ({ s, i })).filter(x => x.s.do === 'explain' && !x.s.star), 'star: true on each explain.');
// The questions for the parent are asked of one child
const plural = (lesson.talk ?? []).filter(t => /(?<![\p{L}])\p{L}+(?:είτε|άτε|ήσετε|ήσατε|ούσατε|είστε|έστε)(?![\p{L}])|(?<![\p{L}])(?:εσείς|σας)(?![\p{L}])/iu.test(t.replace(/(?<![\p{L}])είτε(?![\p{L}])/giu, '')));
pending('the questions to talk about are in the singular', !plural.length, plural.map(t => t.slice(0, 40)).join(' | '));
how('«Πώς εξηγείς…», «Τι θα έκανες…», not «εξηγείτε», «κάνατε».');
// No clock, no race: time pressure costs an ADHD reader accuracy and calm (docs/research/adhd-long-text-study.md)
const toHer = lesson.script.flatMap(s => s.do === 'move' ? [s.text] : s.do === 'explain' ? [s.prompt, ...(s.stems ?? [])] : s.do === 'choose' ? [s.question, ...s.options.map(o => o.label)] : []);
const clocked = toHer.filter(t => /χρονόμετρ|δευτερόλεπτ|(?<![\p{L}])λεπτ(?:ό|ά)(?![\p{L}])|γρήγορα|προλάβ|πρόλαβ|πριν τελειώσει/iu.test(t));
pending('nothing said to her sets a clock or a race', !clocked.length, clocked.map(t => t.slice(0, 40)).join(' | '));
how('Count things, not time: «κάνε 10 αναπηδήσεις», «μέτρα ως το 10». Never a timer, a countdown or «όσο πιο γρήγορα».');
// The two checks above read word edges with \b, which JavaScript knows only for latin letters: «στον χάρτη» and
// «π.χ.» pass them. The same checks with Greek word edges, pending so the owner sees what they find first.
const EDGE = '(?![\\p{L}])';
const POINTS2 = new RegExp(`φωτογραφί|εικόν(?:α|ες|ας)${EDGE}|χάρτ(?:η|ης|ες)${EDGE}|πίνακ(?:α|ας|ες)${EDGE}|σκίτσ`, 'iu');
const pointing2 = lesson.pieces.flatMap(p => p.image ? [] : p.sentences.map((s, k) => ({ p, k, s })).filter(x => POINTS2.test(x.s)));
pending('a sentence that points at a picture has the picture on its piece (Greek word edges)', !pointing2.length, pointing2.map(x => `${x.p.id}[${x.k}]: ${x.s.slice(0, 60)}`).join(' | '));
how('As the check of the same name. If the sentence only names a map or a table in passing, say so to the owner.');
const UNSAID2 = /[()/]|(?<![\p{L}])\p{L}{1,3}\.\p{L}{1,2}\.|\d\s*(?:μ\.|χλμ|οC|°)/u;
const unsaid2 = own.filter(t => UNSAID2.test(t));
pending('your own text is written as it is said (Greek word edges: «π.χ.», «κ.ά.»)', !unsaid2.length, unsaid2.map(t => t.slice(0, 50)).join(' | '));
how('As the check of the same name.');

// --- Pending, 2026-11-28: what two blind judges found in κεφ. 17's lessons istoria-e-17-c/d/e (harden).
// Words compared by stem: lowercase, accents dropped, the first 5 letters
const fold = t => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
const stem5 = w => fold(w).slice(0, 5);
const contentStems = t => new Set(words(t).filter(w => w.length >= 4).map(stem5));
const readOrder = [...new Set(lesson.script.filter(s => s.do === 'read').map(s => s.piece))].map(id => lesson.pieces.find(p => p.id === id)).filter(Boolean);
const pieceOrder = [...readOrder, ...lesson.pieces.filter(p => !readOrder.includes(p))];

// A breath alone is no move (source.md): the restlessness the move is for stays, and she sits through the next pieces
// with it. Found: two judges, istoria-e-17-c (the move after p6, «a move every 2-3 pieces» counted it), 2026-11-28.
const BREATH = /ανασ|αναπν|εισπν|εκπν/;
const BODY = /σηκ|τεντ|περπατ|βημα|πηδ|κυκλ|καθισμ|χερ|ποδ|ωμο|ωμων|κουν|σωμα|τρεξ|χορευ|χορεψ|γυρν|γυρισ|σκυψ|αγγιξ|στριψ|λυγισ|κεφαλ|λαιμ|γονατ|παλαμ/;
const breathOnly = lesson.script.map((s, i) => ({ s, i })).filter(x => x.s.do === 'move' && plays(x.s, 'adhd') && BREATH.test(fold(x.s.text ?? '')) && !BODY.test(fold(x.s.text ?? '')));
check('[adhd] every move moves the body (a breath alone is none)', !breathOnly.length, breathOnly.map(where).join(' '));
how('Make it a move of the body she can do by her chair: «σήκω και κάνε 5 κύκλους με τους ώμους», «κάνε 5 καθίσματα». A breath may come with it, never alone.');

// A false true-false with «πάντα», «ποτέ», «μόνο»… is answered by the word, not by the piece: a child learns that
// absolutes are false. Found: two judges, istoria-e-17-c (p4's, «πάντα»), 2026-11-28. Not «όλοι», «κανένας»: a piece
// that teaches «not all» (only some volcanoes, only some inhabitants) is rightly asked as «όλοι…;» (the sweep)
const ABS_TF = /(?<![\p{L}])(?:πάντα|πάντοτε|ποτέ|μόνο|καθόλου)(?![\p{L}])/iu;
must('a false true-false says no «πάντα», «ποτέ», «μόνο», «καθόλου»', asksAll.filter(x => x.q.type === 'true-false' && x.q.correctValue === false && ABS_TF.test(x.q.question ?? '')),
  'Make it false by a fact the piece gives (a wrong who, what, where or why), not by an absolute word; or make it a true statement in her own words.');

// A true true-false that is its piece's sentence (or the sentence's «Πιο απλά») almost word for word is answered by
// recognising it, not by understanding (source.md «Questions»). Found: two judges, istoria-e-17-e (p3, p6), 2026-11-28.
const STOP = new Set(['αυτο', 'αυτη', 'αυτα', 'αυτω', 'αυτοι', 'αυτου', 'αυτης', 'εναν', 'ενας', 'στην', 'στον', 'στις', 'στους', 'οταν', 'οπως', 'οποι', 'οποιο', 'οποια', 'ηταν', 'ειναι', 'ειχα', 'ειχε', 'εχουν', 'εχει', 'πολυ', 'πολλ', 'πολλο', 'πολλε', 'πολλα', 'μετα', 'πριν', 'τους', 'μονο', 'ακομ', 'ομως', 'γιατι', 'εκει', 'κατα', 'μεσα', 'εξω', 'πανω', 'κατω', 'αλλα', 'αλλοι', 'αλλου', 'αλλες', 'αλλο', 'αλλη', 'καποι', 'μαζι', 'ολους', 'ολοι', 'ολες', 'ολα', 'ολων']);
const optionStems = t => new Set([...contentStems(t)].filter(w => !STOP.has(w)));
// Against the sentence alone and against its «Πιο απλά» alone: a statement that takes a clause from each is reworded
const copied = asksAll.filter(x => x.q.type === 'true-false' && x.q.correctValue === true && x.s.piece).filter(x => {
  const p = lesson.pieces.find(p => p.id === x.s.piece), a = optionStems(x.q.question ?? '');
  // Under 3 content words («Η Σαντορίνη έχει ηφαίστειο») is a short fact, not a copied sentence
  if (!p || a.size < 3) return false;
  return p.sentences.some((s, k) => [s, p.easy?.[k] ?? ''].some(t => { const b = optionStems(t); return [...a].filter(w => b.has(w)).length / a.size >= 0.8; }));
});
must('a true true-false is not its piece\'s sentence word for word', copied,
  'Say the fact in other words (a cause, a who, a what for), or ask it as another type: copied, it is answered by recognising the sentence.');

// The sections of the book's pages (the coverage check's), each with the trigrams that are its alone: not in another
// section, nor in the text before the first heading
const tri = t => { const w = words(t); return new Set(w.slice(2).map((x, i) => `${w[i]} ${w[i + 1]} ${x}`)); };
const preGrams = (() => { const out = []; for (const line of pageText.split('\n')) { if (HEAD.test(line.trim())) break; out.push(line); } return tri(out.join('\n')); })();
const secGrams = sections.map(s => tri(s.text));
const ownGrams = secGrams.map((g, k) => [...g].filter(x => !preGrams.has(x) && secGrams.every((h, j) => j === k || !h.has(x))));
const ownHits = ownGrams.map(g => g.filter(x => pieceGrams.has(x)).length);
const isLeftOut = sec => named.some(n => n && norm(sec.head).toLowerCase().includes(n.replace(/^[α-θ][.΄]\s*/, '')));

// A wrong option made of a section she hasn't read yet is one nobody picks: a free answer. Found: two judges,
// istoria-e-17-e (p4's and p5's choices, from the Arabs' section), 2026-11-28.
const sectionOf = p => { const g = tri(p.sentences.join(' ')); let best = -1, n = [...g].filter(x => preGrams.has(x)).length;
  secGrams.forEach((h, k) => { const m = [...g].filter(x => h.has(x)).length; if (m > n) { n = m; best = k; } }); return best; };
const pieceStems = lesson.pieces.map(p => ({ p, sec: sectionOf(p), stems: optionStems([...p.sentences, ...Object.values(p.easy ?? {}), ...(p.glossary ?? []).flatMap(g => [g.term, g.meaning])].join(' ')) }));
const ahead = sections.length < 2 ? [] : asksAll.filter(x => x.s.piece && !x.s.recall && ['multiple-choice', 'fill-blank'].includes(x.q.type)).filter(x => {
  const at = pieceOrder.findIndex(p => p.id === x.s.piece), here = pieceStems.find(e => e.p.id === x.s.piece);
  if (at < 0 || !here) return false;
  const seen = new Set([...optionStems(x.q.question ?? x.q.prompt ?? ''), ...optionStems(x.q.textWithGaps ?? ''),
    ...pieceOrder.slice(0, at + 1).flatMap(p => [...pieceStems.find(e => e.p === p).stems])]);
  const wrong = x.q.type === 'multiple-choice' ? x.q.options.filter((_, k) => k !== x.q.correctIndex) : x.q.options.filter(o => !x.q.correctAnswers.includes(o));
  // One everyday word met later («ποτάμι», «βάρκες») is a fair near miss; a name or two words of the later part are not
  return wrong.some(o => {
    const known = [...optionStems(String(o))].filter(w => pieceStems.some(e => e.stems.has(w)));
    const names = new Set(String(o).split(/\s+/).slice(1).filter(w => /^\p{Lu}/u.test(w)).flatMap(w => [...optionStems(w)]));
    return (known.length >= 2 || known.some(w => names.has(w))) && known.every(w => !seen.has(w) && pieceStems.every(e => !e.stems.has(w) || e.sec > here.sec));
  });
});
must('no wrong option made only of a section she hasn\'t read yet', ahead,
  'Take the wrong option from what she has read: a thing this piece or an earlier one says, or a near miss of the answer.');

// A piece that opens on a verb with no subject («Έκαναν…») was cut from the sentence that says who: it ended the piece
// before (a sentence that announces, a list split in two). Found: three judges, istoria-e-17-d (p2), 2026-11-28.
const subjectless = lesson.pieces.slice(1).filter(p => { const w = (p.sentences[0] ?? '').trim().split(/\s+/)[0].replace(/[^\p{L}]/gu, '');
  return /^\p{Lu}/u.test(w) && w.length >= 4 && /(?:αν|ουν)$/.test(fold(w)) && !['οταν', 'σαν'].includes(fold(w)); });
check('no piece opens on a verb with no subject (its subject ended the piece before)', !subjectless.length, subjectless.map(p => `${p.id}: ${p.sentences[0].split(/\s+/)[0]}`).join(' | '));
how('Move the sentence that says who (the one announcing it) to this piece, or keep the list whole in one piece.');

// The coverage check counts a section covered by trigrams it shares with another section («πέρασαν τον Δούναβη» in
// two): only a section's own trigrams say it has a piece. Found: three judges, istoria-e-17-c (α, no piece, no
// leftOut; the enforced check passed it), 2026-11-28.
const unowned = sections.filter((sec, k) => ownHits[k] < 3 && !isLeftOut(sec));
check('every section has a piece of its own sentences, or is named in leftOut', !unowned.length, unowned.map(x => x.head).join(' | '));
how('Give the section a piece of its own sentences, or add it to "leftOut" with why: the owner decides.');

// Half a section dropped without a word: she misses a part of the chapter and nobody decided it. Cutting a list of
// names is allowed, so this is for the owner to look at. Found: three judges, istoria-e-17-d (α's second half), and
// two, istoria-e-17-c (β's first part), 2026-11-28.
const half = sections.map((sec, k) => ({ sec, k, f: ownGrams[k].length ? ownHits[k] / ownGrams[k].length : 1 })).filter(x => x.f < 0.5 && !isLeftOut(x.sec) && !unowned.includes(x.sec));
check('no section mostly left out without a word (under half of its own text in the pieces)', !half.length, half.map(x => `${x.sec.head} ${Math.round(x.f * 100)}%`).join(' | '));
how('Look at what is out: if it matters (a people, a cause, what happened next), give it a piece; if it is a list of names, fine; else name it in "leftOut" with why.');

// A people or person a section is about is met first where the book introduces them («Οι Άβαροι ήταν λαός…»), not
// mid-raid: she reads about someone nobody told her of. Found: two judges, istoria-e-17-c (p4's two peoples, p8's
// Mohammed), 2026-11-28. Names: the capitalised words of the lettered heading, split on «και», matched by an accentless
// stem of 4-5 letters (the ending dropped: «Άβαροι», «Αβάρων»); the heading line is no sentence.
const bookTokens = [];
{ let sid = 0; for (const t of book.split(' ')) { for (const w of t.replace(/[.,;:!?·()"…—–]/g, ' ').split(' ').filter(Boolean)) bookTokens.push({ w, sid }); if (/[.;!?·…]["»)]*$/.test(t)) sid++; } }
const seqAt = (seq, from = 0) => { for (let i = from; i + seq.length <= bookTokens.length; i++) if (seq.every((w, k) => bookTokens[i + k].w === w)) return i; return -1; };
const ARTICLES = new Set(['ο', 'η', 'το', 'οι', 'τα', 'τον', 'την', 'του', 'της', 'των', 'τους']);
const unintroduced = [];
let headFrom = 0;
const heads = sections.map(sec => { const hw = words(sec.head); const at = seqAt(hw, headFrom); if (at >= 0) headFrom = at + hw.length; return { sec, at, end: at + hw.length }; });
heads.forEach(({ sec, at, end }, k) => {
  if (at < 0) return;
  const stop = heads.slice(k + 1).find(h => h.at >= 0)?.at ?? bookTokens.length;
  const names = sec.head.replace(/^[α-θ][.΄]\s*/, '').split(/\s+και\s+/).flatMap(part => part.split(/\s+/).filter(w => /^\p{Lu}/u.test(w) && !ARTICLES.has(w.toLowerCase())).slice(0, 1));
  for (const name of names) {
    const st = stem5(name).slice(0, Math.max(4, Math.min(5, fold(name).length - 2)));
    const has = w => fold(w).startsWith(st);
    // Where a sentence of the lesson is in the book: by a trigram around the name
    const placed = s => { const w = words(s), k0 = w.findIndex(has);
      for (const i of [k0 - 2, k0 - 1, k0, ...w.map((_, i) => i)]) { if (i < 0 || i + 2 >= w.length) continue; const j = seqAt(w.slice(i, i + 3)); if (j >= 0) return j + (k0 - i >= 0 && k0 - i <= 2 ? k0 - i : 0); }
      return -1; };
    // The lesson's first sentence naming them from their section on must be the section's introduction of them: a
    // passing mention in an earlier section («η μετακίνηση των Αβάρων») tells her nothing of who they were
    const first = pieceOrder.flatMap(p => p.sentences.filter(s => words(s).some(has)).map(s => ({ p, pos: placed(s) }))).find(x => x.pos >= at);
    if (!first) continue;
    const intro = bookTokens.slice(end, stop).findIndex(t => has(t.w));
    if (intro >= 0 && bookTokens[end + intro].sid === bookTokens[first.pos].sid) continue;
    unintroduced.push(`${first.p.id}: ${name}`);
  }
});
check('a people or person a section is about is introduced before the lesson tells of them', !unintroduced.length, unintroduced.join(' | '));
how('Take the book\'s sentence that introduces them (who they were, where from) into the piece before the one that tells what they did, or start the piece with it.');

// Where it comes from
if (expect.book) for (const k of ['from', 'to', 'firstPrinted']) check(`book.${k} = ${expect.book[k]}`, src.book?.[k] === expect.book[k], `${src.book?.[k]}`);
if (expect.picturesFrom) {
  const pages = Object.values(src.pictures ?? {}).map(p => p.page);
  for (const pg of expect.picturesFrom) check(`a picture from PDF page ${pg}`, pages.includes(pg), pages.join(','));
}

return results;
}

// As a script: node check.mjs <work dir> [case.json]
if (import.meta.url === `file://${path.resolve(process.argv[1] ?? '')}`) {
const [dir, casePath] = process.argv.slice(2);
const src = JSON.parse(fs.readFileSync(path.join(dir, 'lesson.src.json'), 'utf8'));
const lesson = JSON.parse(fs.readFileSync(path.join(dir, 'package', 'lesson.json'), 'utf8'));
const expect = casePath ? JSON.parse(fs.readFileSync(casePath, 'utf8')) : {};
const pageText = fs.readdirSync(path.join(dir, 'pages-text')).map(f => fs.readFileSync(path.join(dir, 'pages-text', f), 'utf8')).join('\n');
const results = runChecks({ dir, src, lesson, pageText, expect });
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : r.pending ? 'PEND' : r.look ? 'LOOK' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
  if (!r.ok && r.how) console.log(`      → ${r.how}`);
}
const enforced = results.filter(r => !r.pending), waiting = results.filter(r => r.pending);
const failed = enforced.filter(r => !r.ok && !r.look).length;
console.log(`${enforced.length - failed}/${enforced.length} pass`);
console.log(`pending (not enforced until the owner promotes them): ${waiting.filter(r => r.ok).length}/${waiting.length} pass`);
process.exit(failed ? 1 : 0);

}