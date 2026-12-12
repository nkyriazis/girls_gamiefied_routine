// Which words the owner is asked to hear (tools/lessons/speech/README.md, «What the owner hears»). One rule for the
// gate (gate.mjs) and the sign-off page (review.mjs), so the page asks exactly what the gate waits for.
//
// The owner, 2026-12-12: «Most of the time I'm saying OK there» (94 of 110 cards were «sounds right»). So by default
// a word Whisper heard otherwise is asked only when it is the kind the voice got wrong: a name (a capitalised word the
// lesson never writes in lower case, wherever it stands), one of the lesson's hard words, or a number (a digit, or a
// number or ordinal word). Every other word passes unheard. Rules a lesson uses are always asked until signed off
// (gate.mjs). SPEECH_GATE=all asks about every word, as before. Tests: asks.test.mjs.

// The gate's mode, from SPEECH_GATE: unset (or «default») asks by kind, «all» asks everything. Anything else is a
// mistake (the old «lenient», which let everything through, is gone) and stops the build.
export function gateMode(env = process.env) {
  const v = env.SPEECH_GATE ?? '';
  if (v === '' || v === 'default') return 'default';
  if (v === 'all') return 'all';
  throw new Error(`SPEECH_GATE=${v} is not a gate: leave it unset (names, terms and numbers are asked) or set it to all (every word)`);
}

export const fold = w => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// Number and ordinal words, folded: cardinals from two up (ένα/μία/ένας are left out: they are the articles too),
// whole; hundreds, thousands and ordinals by stem with an ending (έκτος is left out: folded it is εκτός, «except»)
const CARDINALS = new Set(('δυο τρια τρεις τεσσερα τεσσερις πεντε εξι εφτα επτα οχτω οκτω εννια εννεα δεκα εντεκα ' +
  'δωδεκα εικοσι τριαντα σαραντα πενηντα εξηντα εβδομηντα ογδοντα ενενηντα εκατο εκατον χιλια').split(' '));
const STEMS = /^(?:(?:(?:δια|τρια|τετρα|πεντα|εξα|επτα|εφτα|οκτα|οχτα|εννια|εννεα)κοσι|χιλιαδ|εκατομμυρι)\p{L}*|(?:πρωτ|δευτερ|τριτ|τεταρτ|πεμπτ|εβδομ|ογδο|εν?νατ|δεκατ|ενδεκατ|δωδεκατ|εικοστ|τριακοστ|εκατοστ|χιλιοστ)(?:ος|ου|ο|ον|η|ης|ην|α|οι|ων|ους|ες))$/u;
export const isNumber = w => /\d/.test(w) || CARDINALS.has(fold(w)) || STEMS.test(fold(w));

// What the lesson writes: its hard words (glossary terms) and every word it writes starting in lower case, folded
function strings(v) {
  return typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
}
export function lessonWords(lesson) {
  const hard = new Set(), lower = new Set();
  for (const p of lesson.pieces ?? []) for (const g of p.glossary ?? []) for (const w of g.term.split(/\s+/)) {
    const f = fold(w);
    if (f.length >= 4) hard.add(f);
  }
  for (const t of strings([lesson.title, lesson.pieces, lesson.script, lesson.talk]))
    for (const w of t.split(/\s+/)) {
      const lead = w.match(/^[^\p{L}]*/u)[0].length;
      if (/^\p{Ll}/u.test(w.slice(lead))) lower.add(fold(w));
    }
  return { hard, lower };
}

// Why an odd word (speech.json: a clip's `odd`, its `at` a span of the clip's `spoken`) is asked, or null when it
// passes unheard. `words`: lessonWords(lesson).
export function whyAsked(odd, clip, { hard, lower }) {
  const [a, b] = odd.at ?? [0, 0];
  const span = (clip.spoken ?? '').slice(a, b);
  const words = (odd.at && span.trim() ? span : odd.said ?? '').split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (isNumber(w)) return 'number';
    const f = fold(w);
    if (hard.has(f)) return 'hard word';
    const lead = w.match(/^[^\p{L}]*/u)[0].length;
    if (/^\p{Lu}/u.test(w.slice(lead)) && f && !lower.has(f)) return 'name';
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
