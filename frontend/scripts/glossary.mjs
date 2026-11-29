// GLOSSARY.md read for check-glossary.mjs (#146): each term's entry, its _Avoid_ words, and how a text is cut
// into words to look for them. Pure functions, tested in src/glossary.test.ts.

/** Lower case, no accents: «Έξτρα» and «εξτρα» are the same word. */
export const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('el');

/**
 * Every term of the glossary by its dev name: its entry's text, and its _Avoid_ list, each item as
 * { word, greek, checkable }. A Greek item is written in «»; an item with a note in parentheses («step
 * (bare)», «forgiveness (in talk)») is about a use, not a word, so it can't be checked by word.
 */
export function parseGlossary(md) {
  const terms = new Map();
  // An entry starts at a line «**Term**: …» and runs until a blank line or the next heading or entry
  const blocks = md.split(/\n(?=\*\*[^*\n]+\*\*:)|\n\s*\n|\n(?=#)/);
  for (const block of blocks) {
    const m = block.match(/^\*\*([^*\n]+)\*\*:\s*([\s\S]*)$/);
    if (!m) continue;
    const [, name, text] = m;
    const avoid = [];
    const list = text.match(/_Avoid_:\s*([\s\S]*?)\.?\s*$/);
    if (list) {
      for (const raw of list[1].split(/,\s*/)) {
        const item = raw.trim().replace(/\.$/, '');
        if (!item) continue;
        const greek = item.match(/^«([^»]+)»$/);
        avoid.push(greek
          ? { word: greek[1], greek: true, checkable: true }
          : { word: item, greek: false, checkable: /^[A-Za-z]+$/.test(item) });
      }
    }
    terms.set(name.trim(), { name: name.trim(), text: text.replace(/\s+/g, ' ').trim(), avoid });
  }
  return terms;
}

/**
 * The words of an identifier, a key or a text, folded: `achievementsOpen` → achievements, open;
 * `.bonus-fab` → bonus, fab; `home.bonus` → home, bonus; «Έξτρα δραστηριότητες» → εξτρα, δραστηριοτητες.
 */
export function words(text) {
  return text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .map(fold);
}

/**
 * The stem a word is looked for by, so its other forms count too: a Greek word loses its ending
 * («δραστηριότητα» → δραστηριοτητ, «γονέας» → γονε), an English one is whole (bonus also finds bonuses).
 */
export function stem(word) {
  const f = fold(word);
  const cut = f.replace(/(εις|ες|ας|ος|ης|ων|α|ε|η|ι|ο|υ|ω|ς)$/u, '');
  return cut !== f && cut.length >= 4 ? cut : f;
}

/** The words of `text` that are a form of `word` (they start with its stem). */
export const formsIn = (text, word) => {
  const s = stem(word);
  return words(text).filter(w => w.startsWith(s));
};
