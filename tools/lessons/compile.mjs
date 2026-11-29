// The lesson's source (work/<id>/lesson.src.json) to the package's lesson.json, and the list of what to cut from the
// book for it. The source is lesson.json as the Pi reads it (shared/lessons.ts), plus where its pictures come from:
//   "book":     { "pdf": "<file under materials/pdf>", "from": <first PDF page>, "to": <last>, "firstPrinted": <number printed on the first> }
//   "pictures": { "<name>": { "page": <PDF page>, "box": [x, y, w, h] } }   (pixels of page-N.png, 150 dpi)
//   or "box": [[x, y, w, h], [x, y, w, h]…]: pictures the book shows apart, cut each and set side by side in that
//   order (the sun and the iceberg a caption calls «αριστερή» and «δεξιά»)
// A piece or a `spot` question names a picture as images/<name>.jpg. `pages` (the book steps) is written from `book`.
// A source written in an older lesson format is written forward first (shared/lessonMigrations.ts), so every tool
// after this one (pack, the checks, show, the video) reads today's format.
// Run by build.sh:  node tools/lessons/compile.mjs <work dir>   writes <work dir>/package/lesson.json and prints the jobs.
import fs from 'node:fs';
import path from 'node:path';
import { spokenLines } from '../../shared/lessons.ts';
import { migrateLesson } from '../../shared/lessonMigrations.ts';

const dir = process.argv[2];
const srcFile = path.join(dir, 'lesson.src.json');
let src = JSON.parse(fs.readFileSync(srcFile, 'utf8'));
{
  const { book: b, pictures: p, leftOut: l, ...rest } = src;
  const { lesson: forward, from } = migrateLesson(rest);
  if (from !== undefined) {
    src = { ...src, ...forward };
    fs.writeFileSync(srcFile, JSON.stringify(src, null, 2) + '\n');
    console.error(`lesson.src.json: written forward from format ${from} to ${forward.format}`);
  }
}
const { book, pictures = {}, leftOut, ...lesson } = src; // leftOut: for the checks and the owner, not the Pi
const fail = msg => { console.error(`lesson.src.json: ${msg}`); process.exit(1); };

if (!book?.pdf || !Number.isInteger(book.from) || !Number.isInteger(book.to) || book.to < book.from || !Number.isInteger(book.firstPrinted))
  fail('"book" needs pdf, from, to (PDF pages) and firstPrinted (the number printed on the first)');
if (!fs.existsSync(path.join('materials/pdf', book.pdf))) fail(`no materials/pdf/${book.pdf}`);

const jobs = [];
const pages = [];
for (let p = book.from; p <= book.to; p++) {
  pages.push({ file: `pages/page-${p}.jpg`, page: String(book.firstPrinted + p - book.from) });
  jobs.push(`page ${p} pages/page-${p}.jpg`);
}
for (const [name, pic] of Object.entries(pictures)) {
  if (!/^[a-z0-9-]+$/.test(name)) fail(`picture name «${name}»: lowercase latin, digits and -`);
  const boxes = Array.isArray(pic.box?.[0]) ? pic.box : [pic.box ?? []];
  const fits = b => b.length === 4 && b.every(n => Number.isInteger(n) && n >= 0) && b[2] > 0 && b[3] > 0;
  if (!Number.isInteger(pic.page) || !boxes.length || !boxes.every(fits))
    fail(`picture «${name}» needs page and box [x, y, w, h] (or a list of them) in pixels of page-N.png`);
  if (boxes.length === 1) jobs.push(`crop ${pic.page} ${boxes[0].join(' ')} images/${name}.jpg`);
  else {
    boxes.forEach((b, k) => jobs.push(`crop ${pic.page} ${b.join(' ')} images/${name}.part${k}.jpg`));
    jobs.push(`join images/${name}.jpg ${boxes.map((_, k) => `images/${name}.part${k}.jpg`).join(' ')}`);
  }
}
// Every picture the lesson names is one this file cuts
const named = [...lesson.pieces.map(p => p.image?.file), ...lesson.script.flatMap(s => [s.question?.image, s.picture])].filter(Boolean);
for (const f of named) if (!Object.keys(pictures).some(n => f === `images/${n}.jpg`)) fail(`${f} is not in "pictures"`);

// Clips already recorded stay until voice.sh writes the list again (it keeps a line whose clip exists)
const out = path.join(dir, 'package', 'lesson.json');
const before = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
const compiled = { ...lesson, pages };
if (before.audio) {
  const said = new Set(spokenLines(compiled));
  compiled.audio = Object.fromEntries(Object.entries(before.audio).filter(([text]) => said.has(text)));
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(compiled, null, 2) + '\n');
console.log(`pdf materials/pdf/${book.pdf}`);
for (const j of jobs) console.log(j);
