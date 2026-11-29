// GLOSSARY.md read for check-glossary.mjs (#146): each term's entry, its _Avoid_ words, and how a text is cut
// into words to look for them. Pure functions, tested in src/glossary.test.ts.
import ts from 'typescript';

/** Lower case, no accents: «Έξτρα» and «εξτρα» are the same word. */
export const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('el');

/**
 * Every term of the glossary by its dev name: its entry's text, and its _Avoid_ list, each item as
 * { word, greek, checkable }. A Greek item is written in «», and a note after it in parentheses says why
 * («δουλειά» (that is a chore)): the word is checked. An English item is a word or a phrase («routine
 * assignment», found word by word); one with a note in parentheses («step (bare)», «forgiveness (in talk)»)
 * is about a use, not a word, so it can't be checked by word.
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
        const greek = item.match(/^«([^»]+)»(?:\s*\([^)]*\))?$/);
        avoid.push(greek
          ? { word: greek[1], greek: true, checkable: true }
          : { word: item, greek: false, checkable: /^[A-Za-z]+(?: [A-Za-z]+)*$/.test(item) });
      }
    }
    terms.set(name.trim(), { name: name.trim(), text: text.replace(/\s+/g, ' ').trim(), avoid });
  }
  return terms;
}

/**
 * The small words (#146 slice 6): the table «Words on the kids' screens», one row per meaning, each with what to
 * say and what to avoid, as the «»-quoted items of its cells. «Αναμονή επιβεβαίωσης/έγκρισης» is two items,
 * «Αναμονή επιβεβαίωσης» and «Αναμονή έγκρισης»; a note after an item («Κλείσιμο» (the ✕'s word)) is left out.
 */
export function parseSmallWords(md) {
  const at = md.indexOf("## Words on the kids' screens");
  if (at < 0) return [];
  const rows = [];
  for (const line of md.slice(at).split('\n').slice(1)) {
    if (line.startsWith('#')) break;
    const cells = line.split('|').slice(1, -1).map(c => c.trim());
    if (cells.length !== 3 || cells[0] === 'Meaning' || /^-+$/.test(cells[0])) continue;
    const quoted = cell => [...cell.matchAll(/«([^»]+)»/g)].flatMap(([, q]) => {
      const m = q.match(/^(.*?)(\S+)\/(\S+)$/u);
      return m ? [m[1] + m[2], m[1] + m[3]] : [q];
    });
    rows.push({ meaning: cells[0], say: quoted(cells[1]), avoid: quoted(cells[2]) });
  }
  return rows;
}

/**
 * Where `text` says a small word to avoid: a word or a phrase in any of its forms (formsIn), or, for an
 * abbreviation («κεφ.»), as written, dot and all, and not inside a longer word.
 */
export const smallWordIn = (text, word, given) => {
  if (!word.endsWith('.')) return formsIn(text, word, given);
  const re = new RegExp(`(?<!\\p{L})${fold(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gu');
  return fold(text).match(re) ?? [];
};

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

/**
 * The words of `text` that are a form of `word` (they start with its stem). `given` is the stem to look for
 * instead, where stem() would keep too much: «δώρο» keeps its ending (a 3-letter stem is too short to cut to),
 * so it would miss «Δώρα»; given «δωρ», it finds both. It may also be { stem, except }, where the stem would take
 * another word too: «μάθημα»'s μαθημ starts «Μαθηματικά», a category's label, so { stem: 'μαθημ', except:
 * 'μαθηματικ' }. A phrase («Κέρδισε αστέρια») is found word by word in a row, each word by its stem, and comes
 * back as the words it matched.
 */
export const formsIn = (text, word, given) => {
  const found = words(text);
  const parts = words(word);
  if (parts.length <= 1) {
    const { stem: g, except } = typeof given === 'object' && given !== null ? given : { stem: given };
    const s = g ? fold(g) : stem(word);
    return found.filter(w => w.startsWith(s) && !(except && w.startsWith(fold(except))));
  }
  const stems = parts.map(stem);
  const out = [];
  for (let i = 0; i + stems.length <= found.length; i++) {
    if (stems.every((s, j) => found[i + j].startsWith(s))) out.push(found.slice(i, i + stems.length).join(' '));
  }
  return out;
};

/**
 * Whether a name says a use's word where it shouldn't (check-glossary.mjs, a rule's `uses`): a word of the name
 * starts with `word`, and the name isn't one of `names` (those the word may still stand in), nor is the word right
 * after `after` (Script step: `step` only as in scriptStep, ScriptStepResult; never a bare `step` or `steps`).
 */
export const nameSays = ({ word, names = [], after }, name) => {
  if (names.includes(name)) return false;
  const ws = words(name);
  return ws.some((w, i) => w.startsWith(word) && !(after && ws[i - 1] === after));
};

/**
 * The words of `text` a term owns by `stem`, an explicit prefix rather than stem()'s cut ending: «επιτυχ»
 * finds «επιτυχία», «επιτυχώς», «επιτυχής» and «επιτυχημένα» alike (stem('επιτυχία') is επιτυχι, which
 * «επιτυχώς» doesn't start with), and «πετυχ» never «απέτυχε».
 */
export const stemIn = (text, stem) => {
  const s = fold(stem);
  return words(text).filter(w => w.startsWith(s));
};

/**
 * A stylesheet's names, where a word could hide: each rule's selector (an at-rule's prelude too) and every
 * custom property, defined or used, with its line. Comments and values are left out.
 */
export function cssNames(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const out = [];
  const lineAt = i => src.slice(0, i).split('\n').length;
  // A selector is what stands before a «{», back to the last «{», «}» or «;»
  for (const m of src.matchAll(/([^{};]+)\{|(--[A-Za-z0-9_-]+)/g)) {
    if (m[1] !== undefined) {
      const text = m[1].trim();
      // the custom properties inside a prelude are found on their own
      if (text) out.push({ kind: 'selector', text, line: lineAt(m.index + m[1].indexOf(text)) });
      for (const p of m[1].matchAll(/--[A-Za-z0-9_-]+/g)) out.push({ kind: 'property', text: p[0], line: lineAt(m.index + p.index) });
    } else out.push({ kind: 'property', text: m[2], line: lineAt(m.index) });
  }
  return out;
}

/** The name a node declares (a variable or a function), if it declares one. */
const declared = node => ((ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name && ts.isIdentifier(node.name)
  ? node.name.text : undefined);

/** The help anchor a node stands for: a tour step `{ el: 'x', … }`, or a JSX element placed with `{...help('x')}`. */
function anchorOf(node) {
  if (ts.isObjectLiteralExpression(node)) {
    const el = node.properties.find(p => ts.isPropertyAssignment(p) && p.name.getText() === 'el');
    return el && ts.isStringLiteralLike(el.initializer) ? el.initializer.text : undefined;
  }
  const attrs = ts.isJsxElement(node) ? node.openingElement.attributes : ts.isJsxSelfClosingElement(node) ? node.attributes : undefined;
  for (const a of attrs?.properties ?? []) {
    const call = ts.isJsxSpreadAttribute(a) ? a.expression : undefined;
    if (call && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === 'help'
      && call.arguments[0] && ts.isStringLiteralLike(call.arguments[0])) return call.arguments[0].text;
  }
  return undefined;
}

/**
 * A TypeScript file's names and strings, each { line, kind ('identifier' or 'string'), text, part }. `skip`
 * names declarations left out whole (a migration's old names). `parts` names the parts of the file a term
 * lives in, each a declaration (`KIND_WORDS`, `DeedCard`) or a help anchor (the tour step `{ el: 'x' }` and
 * the element placed with `{...help('x')}`): `part` is the one a text is inside, if any. `found` lists the
 * parts seen, so a part that is gone from the file can be told.
 */
export function codeTexts(src, rel, { skip = [], parts = [] } = {}) {
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const texts = [];
  const found = new Set();
  const at = node => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const visit = (node, part) => {
    const name = declared(node);
    if (name && skip.includes(name)) return;
    const mine = [name, anchorOf(node)].find(p => p !== undefined && parts.includes(p));
    if (mine !== undefined) found.add(mine);
    const inside = part ?? mine;
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) texts.push({ line: at(node), kind: 'identifier', text: node.text, part: inside });
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) texts.push({ line: at(node), kind: 'string', text: node.text, part: inside });
    ts.forEachChild(node, child => visit(child, inside));
  };
  visit(sf, undefined);
  return { texts, found: [...found] };
}
