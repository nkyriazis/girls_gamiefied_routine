# Brief: find the pages asked

You find where the pages the owner asked for are in the mirrored books and give the lesson an id. You write
nothing.

- A lesson covers **the pages asked, no more** (#160): the school goes over a few pages at a time, not a chapter.
  «Ιστορία σελίδες 41–43» is printed pages 41 to 43, even when the chapter goes on to 45; whatever of the chapter
  lies outside them is a **remainder** (GLOSSARY.md), for a later request. Only «… κεφάλαιο N» asks for a whole
  chapter: then the pages run from its title to the page before the next chapter's title.
- `materials/index/TOC.md` lists every book. `python3 -I` over `materials/index/passages.jsonl` (fields `id`,
  `loc` = «σελ. N», `text`) finds the pages.
- `loc` is the **PDF's page**, not the number printed on it. Return both: `from`/`to` are the PDF pages of the
  printed pages asked, `firstPrinted` is the number printed on the first one.
- Use the student book (Βιβλίο Μαθητή). The teacher's book (Βιβλίο Εκπαιδευτικού) says the chapter's goals: read
  them and return them in a few lines, for whoever writes the lesson.
- Say which chapter (or section) the pages start in and where it ends, so the writer can name the remainder: the
  chapter's pages before the first page asked and after the last.
- The id, lowercase ascii: by printed pages, `<subject>-<grade letter>-<from>[-<to>]`: `istoria-g-41-43`,
  `kpa-e-46` (one page). A whole chapter asked: `<subject>-<grade letter>-<chapter>`, `istoria-e-14`.
- ASKED, the lesson's first line (GLOSSARY.md: Asked), from the request in the kids' screens' words: «Ιστορία
  σελίδες 41–43», «ΚΠΑ σελίδα 46», «Ιστορία κεφάλαιο 16» (never «σελ.» or «κεφ.»).
- Not sure which pages were meant (a page number that is no page of that book, a grade not given): say so in
  `doubts`, don't guess silently.
