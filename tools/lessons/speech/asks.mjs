// Which words the owner is asked to hear (tools/lessons/speech/README.md, «What the owner hears»). One rule for the
// gate (gate.mjs) and the sign-off page (review.mjs), so the page asks exactly what the gate waits for.
//
// The owner, 2026-12-12: «Most of the time I'm saying OK there» (94 of 110 cards were «sounds right»). So by default
// a word Whisper heard otherwise is asked only when it is the kind the voice got wrong: a name or a term (a capital
// letter not at a sentence's start, or one of the lesson's hard words) or a number (any digit: «1821», «11ο»). Every
// other word passes unheard. Rules a lesson uses are always asked until signed off (gate.mjs). SPEECH_GATE=all asks
// about every word, as before.

// The gate's mode, from SPEECH_GATE: unset (or «default») asks by kind, «all» asks everything. Anything else is a
// mistake (the old «lenient», which let everything through, is gone) and stops the build.
export function gateMode(env = process.env) {
  const v = env.SPEECH_GATE ?? '';
  if (v === '' || v === 'default') return 'default';
  if (v === 'all') return 'all';
  throw new Error(`SPEECH_GATE=${v} is not a gate: leave it unset (names, terms and numbers are asked) or set it to all (every word)`);
}

const fold = w => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// The words of the lesson's hard words (pieces[].glossary[].term), folded; short ones («το») left out
export function hardWords(lesson) {
  const out = new Set();
  for (const p of lesson.pieces ?? []) for (const g of p.glossary ?? []) for (const w of g.term.split(/\s+/)) {
    const f = fold(w);
    if (f.length >= 4) out.add(f);
  }
  return out;
}

// Where a sentence starts: the text before the word ends on . ! ; · … ? (and closing quotes), or is empty
const atSentenceStart = (text, i) => /(?:^|[.!;·…?][»”")]*)$/u.test(text.slice(0, i).replace(/[\s«“"(\[]+$/u, ''));

// Why an odd word (speech.json: a clip's `odd`, its `at` a span of the clip's `spoken`) is asked, or null when it
// passes unheard. `hard`: hardWords(lesson).
export function whyAsked(odd, clip, hard) {
  const text = clip.spoken ?? '';
  const [a, b] = odd.at ?? [0, 0];
  const words = [];
  for (const m of text.slice(a, b).matchAll(/\S+/g)) words.push({ w: m[0], i: a + m.index });
  if (!words.length) words.push(...odd.said.split(/\s+/).map(w => ({ w, i: -1 })));
  for (const { w, i } of words) {
    if (/\d/.test(w)) return 'number';
    if (hard.has(fold(w))) return 'hard word';
    const lead = w.match(/^[^\p{L}]*/u)[0].length;
    if (/^\p{Lu}/u.test(w.slice(lead)) && i >= 0 && !atSentenceStart(text, i + lead)) return 'name';
  }
  return null;
}

// The sentence of `text` that holds [a, b), as [before, the words, after]: what a sign-off card shows
export function sentenceAround(text, at) {
  if (!at) return ['', text, ''];
  const [a, b] = at;
  let start = 0, end = text.length;
  for (const m of text.matchAll(/[.!;·…?]+[»”")]*\s+/gu)) {
    const e = m.index + m[0].length;
    if (e <= a) start = e;
    else { end = Math.max(b, m.index + m[0].trimEnd().length); break; }  // the first end after the word, or in it
  }
  return [text.slice(start, a), text.slice(a, b), text.slice(b, end)];
}
