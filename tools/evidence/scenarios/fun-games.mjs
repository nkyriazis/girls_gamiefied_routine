// Plays EVERY fun game (🎲) both ways, at 1280x800, 800x480 and 390x844: shared (one page, every kid acts) and own
// (two browser contexts, one kid each, the second joins from «Παίζεται τώρα»).
//  - each kid's first move goes through the board with a real touch (tap, press, drag); the server's state says which move is legal
//  - the move shows on every screen, read from the DOM (a data-* attribute the board takes from the new state)
//  - no page error, no scroll, no button under 44 px or covered
//  - at 390x844 shared each game is also played to its end, and its end bar and «Πάλι!» are checked
// Exits 1 on a failure; one screenshot per case. A game this file has no moves for fails.
//   APP=http://localhost:5187 API=http://localhost:5187 tools/evidence/record.sh tools/evidence/scenarios/fun-games.mjs .evidence/fun-games
//   (ONLY=maze and SIZES=390 narrow it down)
import fs from 'fs';
import { start, pause, APP } from '../kit.mjs';
import { slide, MAZE_DIRS, mazeRules } from '/repo/shared/fun/maze.ts';
import { WORD_PUZZLES, wordKey } from '/repo/shared/fun/words.ts';

const API = process.env.API ?? APP;
// The kinds are FUN_RULES' keys (shared/fun/index.ts, read as text: its siblings import without an extension, which plain Node can't resolve)
const FUN_KINDS = [...fs.readFileSync('/repo/shared/fun/index.ts', 'utf8').matchAll(/\b(\w+): \1Rules\b/g)].map(m => m[1]);
const SIZES = [{ width: 1280, height: 800 }, { width: 800, height: 480 }, { width: 390, height: 844 }]
  .filter(s => !process.env.SIZES || process.env.SIZES.split(',').includes(String(s.width)));
const KINDS = FUN_KINDS.filter(k => !process.env.ONLY || process.env.ONLY === k);
const post = (p, b) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
const ARROW = { up: '▲', down: '▼', left: '◀', right: '▶' };

const until = async (fn, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fn()) return true; await pause(40); } return false; };
const watch = page => { // `game` is the one `want` names, else the newest
  const seen = { all: [], want: null, get game() { return this.all.find(g => g.id === this.want) ?? (this.want ? null : this.all[0] ?? null); } };
  page.on('websocket', ws => ws.on('framereceived', f => {
    try { const m = JSON.parse(f.payload); if (m.type === 'STATE') seen.all = m.payload.funGames ?? []; } catch { /* not a state */ }
  }));
  return seen;
};
const cdps = new WeakMap();
/** A real touch: a tap, or a drag through points [x, y, ...] */
const touch = {
  async tapEl(page, loc) {
    const r = await loc.boundingBox();
    if (!r) throw new Error('nothing to tap');
    await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  },
  async drag(page, pts) {
    let s = cdps.get(page);
    if (!s) { s = await page.context().newCDPSession(page); cdps.set(page, s); }
    const at = (type, i) => s.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: pts[i][0], y: pts[i][1] }] });
    await at('touchStart', 0);
    for (let i = 1; i < pts.length; i++) { await at('touchMove', i); await pause(30); }
    await at('touchEnd', 0);
  },
};

/** Everything a kid needs to touch is there: in sight, no scroll, 44 px, not covered */
const layoutNow = page => page.evaluate(() => {
  const bad = [];
  const doc = document.scrollingElement;
  if (doc.scrollHeight > innerHeight + 1 || doc.scrollWidth > innerWidth + 1) bad.push('page scrolls');
  for (const sel of ['.fun-screen', '.fun-board']) {
    const el = document.querySelector(sel);
    if (el && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) bad.push(`${sel} scrolls ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`);
  }
  const els = [...document.querySelectorAll('.fun-screen button, .fun-screen [role=button], .help-anchor.floating .help-btn')];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    const name = `${el.className || el.tagName}|${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 14)}`;
    if (r.width < 43.5 || r.height < 43.5) bad.push(`small ${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    if (!top || !(top === el || el.contains(top) || top.contains(el))) bad.push(`covered or off screen ${name}`);
  }
  return bad;
});

/** Springs and slide-ins are still moving a moment after a move: a problem must stay when looked at again */
const layout = async page => {
  const bad = await layoutNow(page);
  if (!bad.length) return bad;
  await pause(900);
  return layoutNow(page);
};

// What a board shows of its state, for the DOM: [selector, attribute, value from the state]
const SIGNS = {
  pairs: s => [['.pairs-board', 'data-flips', s.flips]],
  maze: s => [['.maze-root', 'data-moves', s.moves]],
  draw: s => [['.draw-root', 'data-phase', s.phase], ['.draw-root', 'data-strokes', s.strokes.length], ['.draw-root', 'data-round', s.round]],
  echo: s => [['.echo-board', 'data-seq', s.seq]],
  boxes: s => [['.boxes-root', 'data-edges', s.edges.filter(o => o !== null).length]],
  words: s => [['.words-board', 'data-found', s.found.length]],
};

/**
 * The first moves, through the board with touch. ctx: { game(): the game now, pageOf(kidId), pages, kids, shared, fail(msg), moved(kidId, signed) }
 * Each one returns after the state moved and every screen shows it (ctx.moved checks that).
 */
const TOUCH = {
  async pairs(ctx) {
    for (let n = 0; n < 4 && ctx.touched.size < ctx.kids.length; n++) {
      const s = ctx.game().state, kid = s.turn;
      const page = ctx.pageOf(kid);
      const j = s.cards.findIndex((c, i) => i > 0 && c !== s.cards[0] && s.found[i] === null);
      await pause(1300); // a miss stays on show for a moment
      for (const i of [0, j]) {
        const flips = ctx.game().state.flips;
        await touch.tapEl(page, page.locator('.pairs-card').nth(i));
        if (!await until(() => ctx.game().state.flips > flips)) return ctx.fail(`a tap on card ${i} was not played`);
        await ctx.moved(kid);
      }
    }
  },
  async maze(ctx) {
    for (let n = 0; n < 12 && ctx.touched.size < ctx.kids.length; n++) {
      const s = ctx.game().state;
      const want = ctx.kids.find(k => !ctx.touched.has(k.id));
      let dir = MAZE_DIRS.find(d => s.owners[d].includes(want.id) && slide(s, d));
      let kid = want.id;
      if (!dir) { // nowhere to go for her from here: the other kid's slide changes the place
        dir = MAZE_DIRS.find(d => s.owners[d].length && slide(s, d)); kid = s.owners[dir][0];
      }
      const page = ctx.pageOf(kid);
      const moves = s.moves;
      await touch.tapEl(page, page.locator(`.maze-key[aria-label="${ARROW[dir]}"]`).first());
      if (!await until(() => ctx.game().state.moves > moves)) return ctx.fail(`a press of ${ARROW[dir]} was not played`);
      await ctx.moved(kid);
      await pause(700); // the slide
    }
  },
  async draw(ctx) {
    const s0 = ctx.game().state, D = s0.drawer, G = s0.order.find(i => i !== D);
    const dp = ctx.pageOf(D);
    if (ctx.shared) { await touch.tapEl(dp, dp.locator('.draw-peek')); await pause(200); } // uncover the cards
    await touch.tapEl(dp, dp.locator('.draw-word').first());
    if (!await until(() => ctx.game().state.phase === 'draw')) return ctx.fail('a tap on a word card did not start the drawing');
    await ctx.moved(D);
    const box = await dp.locator('.draw-canvas').boundingBox();
    const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
    await touch.drag(dp, [at(0.2, 0.3), at(0.5, 0.6), at(0.8, 0.4)]);
    if (!await until(() => ctx.game().state.strokes.length === 1)) return ctx.fail('a dragged stroke was not played');
    await ctx.moved(D);
    if (ctx.shared) { await touch.tapEl(dp, dp.locator('.draw-go')); await until(() => ctx.game().state.ready); }
    const gp = ctx.pageOf(G);
    const word = ctx.game().state.word;
    await until(async () => (await gp.locator('.draw-option').count()) > 0);
    await touch.tapEl(gp, gp.locator('.draw-option', { hasText: new RegExp(`^${word}$`) }));
    if (!await until(() => ctx.game().state.phase === 'shown')) return ctx.fail('a tap on the right word did not show the answer');
    await ctx.moved(G);
  },
  async echo(ctx) {
    for (let n = 0; n < 5 && ctx.touched.size < ctx.kids.length; n++) {
      const s = ctx.game().state, kid = s.order[s.turn], page = ctx.pageOf(kid);
      const notes = s.phase === 'repeat' ? s.melody : [0];
      let ok = false;
      for (let tries = 0; tries < 8 && !ok; tries++) { // taps while the melody plays are refused: try again
        for (const note of notes) { await touch.tapEl(page, page.locator('.echo-pad').nth(note)); await pause(120); }
        ok = await until(() => ctx.game().state.seq > s.seq, 1500);
        if (!ok) await pause(1500);
      }
      if (!ok) return ctx.fail(`taps on pads (${s.phase}) were not played`);
      await ctx.moved(kid);
    }
  },
  async boxes(ctx) {
    for (let n = 0; n < 10 && ctx.touched.size < ctx.kids.length; n++) {
      const s = ctx.game().state, kid = s.ids[s.turn], page = ctx.pageOf(kid);
      const free = s.edges.flatMap((o, i) => (o === null ? [i] : []));
      const lines = page.locator('.boxes-pad svg > line');
      await until(async () => (await lines.count()) === free.length, 2000);
      const edges = s.edges.filter(o => o !== null).length;
      await touch.tapEl(page, lines.nth(0)); // the first free line, dashed
      if (!await until(() => ctx.game().state.edges.filter(o => o !== null).length > edges)) return ctx.fail('a tap near a line did not draw it');
      await ctx.moved(kid);
    }
  },
  async words(ctx) {
    for (const kid of ctx.kids) {
      const s = ctx.game().state, page = ctx.pageOf(kid.id);
      const key = WORD_PUZZLES[s.puzzle].words.map(wordKey).find(k => !s.found.some(f => wordKey(f.w) === k));
      const slot = ctx.shared ? page.locator('.words-slot').nth(ctx.kids.indexOf(kid)) : page.locator('.words-slot').first();
      const tiles = slot.locator('.words-tile');
      await until(async () => (await tiles.count()) === s.letters.length, 4000);
      for (const ch of key) { // each time from the tiles as they are now: a tapped one is `used`
        const n = await tiles.count();
        let hit = -1;
        for (let i = 0; i < n && hit < 0; i++) {
          if ((await tiles.nth(i).getAttribute('class')).includes('used')) continue;
          if ((await tiles.nth(i).innerText()).toLowerCase() === ch.toLowerCase()) hit = i;
        }
        if (hit < 0) return ctx.fail(`no tile for «${ch}» in ${s.letters}: ${JSON.stringify(await tiles.evaluateAll(els => els.map(e => e.innerText + (e.className.includes('used') ? '*' : ''))))}`);
        await touch.tapEl(page, tiles.nth(hit));
        await pause(300); // the typed row may grow and move the tiles
      }
      const found = s.found.length;
      await touch.tapEl(page, slot.locator('.words-btn.go'));
      if (!await until(() => ctx.game().state.found.length > found)) { await page.screenshot({ path: 'words-fail.png' }); return ctx.fail(`the word ${key} was not played`); }
      await ctx.moved(kid.id);
    }
  },
};

/** What plays a game to its end by the API: a list of [kid, move] for the state now (the loop asks again until it is over) */
const FINISH = {
  pairs: s => {
    const free = s.cards.map((c, i) => (s.found[i] === null ? i : -1)).filter(i => i >= 0);
    if (s.open.length === 1) { const j = free.find(i => i !== s.open[0] && s.cards[i] === s.cards[s.open[0]]); return [[s.turn, { type: 'flip', index: j }]]; }
    const i = free[0], j = free.find(k => k !== i && s.cards[k] === s.cards[i]);
    return [[s.turn, { type: 'flip', index: i }], [s.turn, { type: 'flip', index: j }]];
  },
  maze: s => { // breadth first over the rules themselves
    const queue = [{ s, plan: [] }], seenKeys = new Set();
    while (queue.length) {
      const { s: cur, plan } = queue.shift();
      if (mazeRules.over(cur)) return plan;
      const key = `${cur.at}:${cur.fruit.join(',')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      for (const d of MAZE_DIRS) {
        const kid = cur.owners[d][0];
        if (!kid) continue;
        const move = { type: 'go', dir: d, from: cur.at };
        const next = mazeRules.move(cur, kid, move, Math.random);
        if (next) queue.push({ s: next, plan: [...plan, [kid, move]] });
      }
    }
    return [];
  },
  draw: s => s.phase === 'choose' ? [[s.drawer, { t: 'choose', word: s.choices[0] }]]
    : s.phase === 'draw' ? [[s.order.find(i => i !== s.drawer), { t: 'guess', word: s.word }]]
      : [[s.order[0], { t: 'next', round: s.round }]],
  echo: s => s.phase === 'add' ? [[s.order[s.turn], { type: 'add', note: 0, seq: s.seq }]]
    : [[s.order[s.turn], { type: 'repeat', notes: [(s.melody[0] + 1) % s.pads], seq: s.seq }]],
  boxes: s => [[s.ids[s.turn], { type: 'line', edge: s.edges.findIndex(o => o === null) }]],
  words: (s, ids) => {
    if (s.reached) return [[ids[0], { type: 'finish' }]];
    const key = WORD_PUZZLES[s.puzzle].words.map(wordKey).find(k => !s.found.some(f => wordKey(f.w) === k));
    return [[ids[s.found.length % ids.length], { type: 'word', letters: key }]];
  },
};

const failures = [];
const fail = (c, m) => { failures.push(`${c}: ${m}`); console.log('FAIL', c, m); };

/** The menu to the game: 🎲, the kind's tile, «Παίζουμε» */
async function startFromMenu(k, kind) {
  await k.page.locator('.group-game-fab').click();
  await k.page.locator('.fun-tile').filter({ has: k.page.locator(`img[src$="badge-${kind}.webp"]`) }).click();
  await k.page.locator('.fun-start').click();
}

const results = [];
for (const size of SIZES) {
  const a = await start(`fg-${size.width}-a`, { size, video: false });
  const b = await start(`fg-${size.width}-b`, { size, video: false });
  const errors = [];
  a.page.on('pageerror', e => errors.push(`A ${e.message}`));
  b.page.on('pageerror', e => errors.push(`B ${e.message}`));
  const sa = watch(a.page), sb = watch(b.page);
  const users = (await (await fetch(`${API}/api/admin/data`)).json()).users;
  const [A, B] = users;
  for (const kind of KINDS) for (const way of ['shared', 'own']) {
    const c = `${kind} ${way} ${size.width}x${size.height}`;
    const f = m => fail(c, m);
    errors.length = 0;
    try {
      if (!TOUCH[kind] || !FINISH[kind] || !SIGNS[kind]) { f('no moves for this game in fun-games.mjs'); continue; }
      await a.open('/');
      if (way === 'own') await b.open('/');
      for (const g of sa.all) await fetch(`${API}/api/fun-games/${g.id}?stop=1`, { method: 'DELETE' }); // leftovers of an earlier run
      sa.want = sb.want = null;
      await until(() => !sa.all.length, 3000);
      await startFromMenu(a, kind);
      if (!await until(() => sa.game?.kind === kind, 6000)) { f('the game did not start from the menu'); continue; }
      const id = sa.game.id;
      sa.want = sb.want = id;
      if (way === 'own') {
        await a.page.getByLabel(A.name, { exact: true }).click();
        await b.page.locator('.group-game-fab').click();
        await b.page.locator('.fun-join').first().click();
        await b.page.getByLabel(B.name, { exact: true }).click();
        await until(() => sb.game?.id === id);
        await pause(500);
      }
      const pages = way === 'own' ? [a.page, b.page] : [a.page];
      const touched = new Set();
      const ctx = {
        kids: users, shared: way === 'shared', touched, fail: f, pages,
        game: () => sa.game,
        pageOf: kid => (way === 'own' && kid === B.id ? b.page : a.page),
        // The kid moved by touch: every screen shows the new state, in its DOM
        async moved(kid) {
          touched.add(kid);
          const s = sa.game.state;
          for (const [i, p] of pages.entries()) {
            for (const [sel, attr, want] of SIGNS[kind](s)) {
              const ok = await until(async () => (await p.locator(sel).first().getAttribute(attr)) === String(want), 3000);
              if (!ok) f(`screen ${i} does not show ${attr}=${want} after ${kid}'s move`);
            }
          }
        },
      };
      await TOUCH[kind](ctx);
      if (touched.size < users.length) f(`only ${touched.size} kid(s) moved by touch`);
      if (kind === 'words' && way === 'shared') { // a long found list must not break the layout
        const ids = users.map(u => u.id);
        for (let i = 0; i < 30; i++) {
          const [[kid, move]] = FINISH.words({ ...sa.game.state, reached: false }, ids);
          if (!move.letters) break;
          await post(`/api/fun-games/${id}/move`, { userId: kid, move });
        }
        await pause(800);
      }
      for (const p of pages) for (const m of await layout(p)) f(m);
      await a.shot(`${kind}-${way}-${size.width}-a`);
      if (way === 'own') await b.shot(`${kind}-${way}-${size.width}-b`);
      for (const e of errors) f(`page error: ${e}`);

      if (size.width === 390 && way === 'shared') { // to the end, on a phone: the end bar and «Πάλι!»
        const ids = users.map(u => u.id);
        for (let guard = 0; guard < 300 && !sa.game?.completedAt; guard++) {
          const steps = FINISH[kind](sa.game.state, ids);
          if (!steps.length) break;
          for (const [kid, move] of steps) {
            const was = sa.game.updatedAt;
            await post(`/api/fun-games/${id}/move`, { userId: kid, move });
            await until(() => sa.game?.completedAt || sa.game?.updatedAt !== was, 1500);
            if (sa.game?.completedAt) break;
          }
        }
        if (!sa.game?.completedAt) f('could not be played to its end');
        else {
          await until(async () => (await a.page.locator('.fun-end').count()) > 0, 4000);
          await pause(1200); // the end bar slides in
          const bar = await a.page.locator('.fun-end').boundingBox();
          if (!bar) f('no end bar'); else if (bar.y + bar.height > size.height + 1) f('the end bar is off the screen');
          const again = a.page.getByRole('button', { name: /Πάλι/ });
          if (!await again.count()) f('no «Πάλι!»');
          else {
            for (const m of await layout(a.page)) f(`at the end: ${m}`);
            await a.shot(`${kind}-end-${size.width}`);
            await touch.tapEl(a.page, again);
            if (!await until(() => sa.game && !sa.game.completedAt, 4000)) f('«Πάλι!» did not start the game again');
            if (!await until(async () => (await a.page.locator('.fun-end').count()) === 0, 3000)) f('the end bar stays after «Πάλι!»');
          }
        }
      }
      await fetch(`${API}/api/fun-games/${id}?stop=1`, { method: 'DELETE' });
    } catch (e) {
      f(`threw: ${e.message.split('\n')[0]}`);
    }
    const bad = failures.some(x => x.startsWith(c));
    results.push(`${bad ? 'bad ' : 'ok  '} ${c}`);
    console.log(bad ? 'bad ' : 'ok  ', c);
  }
  await a.finish().catch(() => {});
  await b.finish().catch(() => {});
}
console.log(failures.length ? `${failures.length} failure(s)` : 'all games played both ways');
process.exit(failures.length ? 1 : 0);
