// npm run check-glossary (in lint, #146): the code and the screens follow GLOSSARY.md, one term at a time.
// ENFORCED below lists the terms whose names are done; each slice of #146 adds its own, so a term's words
// can't come back once it is renamed. For each term:
//   - an English _Avoid_ word (read from its GLOSSARY.md entry: a word added there is checked here) is in no
//     identifier, class name, key or string of the code: frontend/src, shared, backend/src, backend/test,
//     the schemas and the example configs (cut into words: `bonusOpen`, `.bonus-fab`, 'home.bonus' all say bonus).
//     Comments aren't code. Migrations name the old words on purpose and are exempt (EXEMPT).
//   - a Greek _Avoid_ word («…») is in no string of the files where the term lives (`scope`: its screens,
//     the kids' and the parents', and the owl's lines), in any of its forms (`stem` in glossary.mjs).
//   - its own UI words (`owns`, which its entry must name) are in no string outside its scope: one word means
//     one thing on every screen («Επιτυχία!» for a gift that went through would read as an achievement).
//     Strings are read wherever a screen's words are written: frontend/src, and shared and backend/src, whose
//     messages reach the parents' page as they come (configChecks.ts's and cron.ts's warnings, the refusals).
// What no check can see is which noun a sentence gives an item: «Η δουλειά «X»» for an achievement reads as
// the chore's word. So whatever names a chores[] item takes its noun from shared/choreKinds.ts, by its kind.
// A Greek word can't be checked everywhere when it is also another term's word («Έξτρα» is the extra
// problems'), which is why the Greek words are checked in the term's own files.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { formsIn, parseGlossary } from './glossary.mjs';

// Paths are the repo's (frontend/src/…); in the dev container the frontend is /app and the repo's other
// folders are mounted beside it (docker-compose.dev.yml), so frontend/ is this script's parent wherever it runs
const FRONTEND = path.resolve(import.meta.dirname, '..');
const ROOT = path.resolve(FRONTEND, '..');
const abs = rel => (rel.startsWith('frontend/') ? path.join(FRONTEND, rel.slice('frontend/'.length)) : path.join(ROOT, rel));

const ENFORCED = [
  {
    term: 'Achievement',
    // The kinds' nouns (shared), the 🌟 button and drawer, the owl there, the parents' inbox card and chores list
    scope: [
      'shared/choreKinds.ts', 'frontend/src/components/choreKinds.ts', 'frontend/src/components/choreKinds.test.ts', 'frontend/src/components/ChoresDrawer.tsx', 'frontend/src/components/ChoresDrawer.help.ts',
      'frontend/src/components/Dashboard.tsx', 'frontend/src/components/Dashboard.help.ts',
      'frontend/src/components/parent/today/InboxCard.tsx', 'frontend/src/components/parent/settings/ChoresEditor.tsx',
    ],
    owns: ['επιτυχία', 'πέτυχα'],
  },
];

// Where the code is, and what may name the old words: the migrations that rename them
const CODE = ['frontend/src', 'shared', 'backend/src', 'backend/test'];
const DATA = ['backend/data.schema.json', 'backend/exercises.schema.json', 'backend/state.schema.json', 'backend/data.example.json', 'backend/exercises.example.json'];
const EXEMPT = [
  /^backend\/src\/configMigrations\.ts$/, /^backend\/test\/dataMigrations\.test\.ts$/, /^backend\/test\/fixtures\//,
  /^backend\/src\/migrate\.ts$/, // the legacy state.json import
  /^frontend\/src\/glossary\.test\.ts$/, // this check's own test, which plants the words
];
const EXEMPT_NODES = { 'backend/src/store.ts': ['MIGRATIONS'] };
// Where the kids' and parents' strings are written: the frontend's, and the server's that the parents' page shows
const STRINGS = ['frontend/src', 'shared', 'backend/src'];

const glossaryFile = path.join(ROOT, 'GLOSSARY.md');
for (const p of [glossaryFile, ...CODE.map(abs)]) {
  if (!fs.existsSync(p)) {
    console.error(`check-glossary: ${p} is not here. In the dev stack, recreate the frontend container so it mounts it ` +
      '(docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d frontend).');
    process.exit(1);
  }
}
const glossary = parseGlossary(fs.readFileSync(glossaryFile, 'utf8'));

const problems = [];
const rules = ENFORCED.map(rule => {
  const entry = glossary.get(rule.term);
  if (!entry) {
    problems.push(`GLOSSARY.md has no term ${rule.term}: ENFORCED names it`);
    return null;
  }
  for (const a of entry.avoid.filter(a => !a.checkable)) problems.push(`${rule.term}: say how to check «${a.word}» (it is not a word)`);
  for (const w of rule.owns) if (!formsIn(entry.text, w).length) problems.push(`${rule.term}: its entry doesn't name «${w}», which ENFORCED says it owns`);
  for (const f of rule.scope) if (!fs.existsSync(abs(f))) problems.push(`${rule.term}: ${f} is in its scope but not here`);
  return {
    ...rule,
    english: entry.avoid.filter(a => a.checkable && !a.greek).map(a => a.word),
    greek: entry.avoid.filter(a => a.checkable && a.greek).map(a => a.word),
  };
}).filter(Boolean);

const files = [];
function walk(rel) {
  if (fs.statSync(abs(rel)).isDirectory()) {
    for (const e of fs.readdirSync(abs(rel))) if (e !== 'node_modules') walk(path.posix.join(rel, e));
  } else if (/\.(tsx?|json)$/.test(rel)) files.push(rel);
}
CODE.forEach(walk);
files.push(...DATA.filter(f => fs.existsSync(abs(f))));
// The owl's recorded lines are keyed by their text: what a bubble says is checked where it is written
const SKIP = [/^frontend\/src\/help\/voice\//];

let texts = 0;
// Each text: where it is, what it is (an identifier, a key or a string), its text
function* textsOf(rel) {
  const src = fs.readFileSync(abs(rel), 'utf8');
  if (rel.endsWith('.json')) {
    const visit = function* (v, where) {
      if (typeof v === 'string') yield { line: where, kind: 'string', text: v };
      else if (Array.isArray(v)) for (const [i, x] of v.entries()) yield* visit(x, `${where}/${i}`);
      else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          yield { line: `${where}/${k}`, kind: 'key', text: k };
          yield* visit(x, `${where}/${k}`);
        }
      }
    };
    yield* visit(JSON.parse(src), '');
    return;
  }
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const skipNodes = EXEMPT_NODES[rel] ?? [];
  const out = [];
  const at = node => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && skipNodes.includes(node.name.text)) return;
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) out.push({ line: at(node), kind: 'identifier', text: node.text });
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) out.push({ line: at(node), kind: 'string', text: node.text });
    else if (ts.isJsxText(node)) out.push({ line: at(node), kind: 'string', text: node.text });
    ts.forEachChild(node, visit);
  };
  visit(sf);
  yield* out;
}

for (const rel of files) {
  if (EXEMPT.some(e => e.test(rel)) || SKIP.some(s => s.test(rel))) continue;
  const onScreen = STRINGS.some(d => rel.startsWith(`${d}/`));
  for (const { line, kind, text } of textsOf(rel)) {
    texts++;
    for (const rule of rules) {
      const inScope = rule.scope.includes(rel);
      for (const word of rule.english) {
        for (const w of formsIn(text, word)) problems.push(`${rel}:${line} ${kind} «${text.trim().slice(0, 60)}» says «${w}»: ${rule.term}, _Avoid_ ${word}`);
      }
      if (kind !== 'string' || !onScreen) continue;
      if (inScope) {
        for (const word of rule.greek) {
          for (const w of formsIn(text, word)) problems.push(`${rel}:${line} «${text.trim().slice(0, 60)}» says «${w}»: ${rule.term}, _Avoid_ «${word}»`);
        }
      } else {
        for (const word of rule.owns) {
          for (const w of formsIn(text, word)) problems.push(`${rel}:${line} «${text.trim().slice(0, 60)}» says «${w}», ${rule.term}'s word: only on its screens (${rule.term} in check-glossary.mjs), or another word`);
        }
      }
    }
  }
}

if (problems.length) {
  console.error(`check-glossary: ${problems.length} problem(s)\n  ` + problems.join('\n  '));
  process.exit(1);
}
const enforced = rules.map(r => `${r.term} (${[...r.english, ...r.greek.map(w => `«${w}»`)].join(', ')})`).join('; ');
console.log(`check-glossary: ${texts} names and texts in ${files.length} files follow the glossary: ${enforced}`);
