// Plays EVERY fun game (🎲) both ways, at 1280x800, 800x480 and 390x844: shared (one page, every kid acts) and own
// (two browser contexts, one kid each, the second joins from «Παίζεται τώρα»). Each kid moves; the move shows on the other
// screen; no page error, no scroll, no button under 44 px or covered. Exits 1 on a failure; one screenshot per case.
//   APP=http://localhost:5187 API=http://localhost:5187 tools/evidence/record.sh tools/evidence/scenarios/fun-games.mjs .evidence/fun-games
//   (ONLY=maze and SIZES=390 narrow it down)
import { start, pause, APP } from '../kit.mjs';
import fs from 'fs';
import { slide, MAZE_DIRS } from '/repo/shared/fun/maze.ts';
import { WORD_PUZZLES, wordKey } from '/repo/shared/fun/words.ts';

const API = process.env.API ?? APP;
const SIZES = [{ width: 1280, height: 800 }, { width: 800, height: 480 }, { width: 390, height: 844 }]
  .filter(s => !process.env.SIZES || process.env.SIZES.split(',').includes(String(s.width)));
// The kinds are FUN_RULES' keys (shared/fun/index.ts, read as text: its siblings import without an extension, which plain Node can't resolve)
const FUN_KINDS = [...fs.readFileSync('/repo/shared/fun/index.ts', 'utf8').matchAll(/\b(\w+): \1Rules\b/g)].map(m => m[1]);
const KINDS = FUN_KINDS.filter(k => !process.env.ONLY || process.env.ONLY === k);
const post = (p, b) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());

/** What each game does to make each kid move, with the game's state in hand: [kid, move] one at a time.
 *  A game with no entry here fails the run: a new game can't skip it. */
const PLAYS = {
  pairs: s => {
    const j = s.cards.findIndex((c, i) => i > 0 && c !== s.cards[0] && s.found[i] === null);
    return [[s.turn, { type: 'flip', index: 0 }], [s.turn, { type: 'flip', index: j }]];
  },
  maze: (s, moved) => { // a direction of a kid who hasn't moved yet, that goes somewhere
    const legal = MAZE_DIRS.filter(d => s.owners[d].length && slide(s, d));
    const dir = legal.find(d => s.owners[d].some(o => !moved.has(o))) ?? legal[0];
    return [[s.owners[dir].find(o => !moved.has(o)) ?? s.owners[dir][0], { type: 'go', dir, from: s.at }]];
  },
  draw: s => s.phase === 'choose' ? [[s.drawer, { t: 'choose', word: s.choices[0] }]]
    : s.phase === 'draw' ? (s.strokes.length === 0 ? [[s.drawer, { t: 'stroke', n: s.seq, color: 1, size: 1, pts: [100, 100, 500, 400, 900, 200] }]]
      : [[s.order.find(i => i !== s.drawer), { t: 'guess', word: s.options.find(o => o !== s.word) }], [s.order.find(i => i !== s.drawer), { t: 'guess', word: s.word }]])
    : [],
  echo: s => s.phase === 'add' ? [[s.order[s.turn], { type: 'add', note: 0, length: s.melody.length }]]
    : [[s.order[s.turn], { type: 'repeat', notes: s.melody, length: s.melody.length }]],
  boxes: s => {
    const e = s.edges.findIndex(o => o === null);
    return [[s.ids[s.turn], { type: 'line', edge: e }]];
  },
  words: (s, moved) => {
    const w = WORD_PUZZLES[s.puzzle].words.map(wordKey).find(k => !s.found.some(f => wordKey(f.w) === k));
    return [[s.playerIds.find(p => !moved.has(p)) ?? s.playerIds[0], { type: 'word', letters: w }]];
  },
};
const players = []; // user ids, in game order

const watch = page => {
  const seen = { game: null };
  page.on('websocket', ws => ws.on('framereceived', f => {
    try { const m = JSON.parse(f.payload); if (m.type === 'STATE') seen.game = m.payload.funGames?.[0] ?? null; } catch { /* not a state */ }
  }));
  return seen;
};

/** Everything a kid needs to touch is there: in sight, no scroll, 44 px, not covered */
const layout = page => page.evaluate(() => {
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

const failures = [];
const fail = (c, m) => { failures.push(`${c}: ${m}`); console.log('FAIL', c, m); };

async function openMenu(k) {
  await k.open('/');
  await k.page.locator('.group-game-fab').click(); await pause(400);
}

for (const kind of KINDS) {
  for (const size of SIZES) for (const way of ['shared', 'own']) {
    const c = `${kind} ${way} ${size.width}x${size.height}`;
    const errors = [];
    const kids = [];
    try {
      const users = (await (await fetch(`${API}/api/admin/data`)).json()).users;
      const ids = users.map(u => u.id);
      players.splice(0, players.length, ...ids);
      if (!PLAYS[kind]) { fail(c, 'no moves for this game in fun-games.mjs'); continue; }
      process.env.APP = APP;
      const a = await start(`fg-${kind}-${way}-${size.width}-a`, { size, video: false });
      kids.push(a);
      a.page.on('pageerror', e => errors.push(e.message));
      const sa = watch(a.page);
      await openMenu(a);
      await a.page.locator('.fun-tile', { hasText: new RegExp(kind === 'x' ? '' : '.') }).filter({ has: a.page.locator(`img[src$="badge-${kind}.webp"]`) }).click(); await pause(300);
      await a.page.locator('.fun-start').click(); await pause(1500);
      if (!sa.game) { fail(c, 'the game did not start from the menu'); continue; }
      const id = sa.game.id;
      let b = null, sb = null;
      const [A, B] = users;
      if (way === 'own') {
        await a.page.getByLabel(A.name, { exact: true }).click(); await pause(300);
        b = await start(`fg-${kind}-${way}-${size.width}-b`, { size, video: false });
        kids.push(b);
        b.page.on('pageerror', e => errors.push(e.message));
        sb = watch(b.page);
        await openMenu(b);
        await b.page.locator('.fun-join').first().click(); await pause(800);
        await b.page.getByLabel(B.name, { exact: true }).click(); await pause(500);
      }
      const server = async () => (await post('/api/debug/noop', {}).catch(() => null), sa.game);
      const board = k => k.page.locator('.fun-board').screenshot();
      const watchers = way === 'own' ? [a, b] : [a];
      const movers = new Set();
      for (let round = 0; round < 12 && movers.size < 2; round++) {
        const s = sa.game.state;
        s.playerIds = sa.game.playerIds;
        const plays = PLAYS[kind](s, movers);
        if (!plays.length) break;
        const [who, move] = plays[0];
        const before = await Promise.all(watchers.map(board));
        const was = sa.game.updatedAt;
        const r = await post(`/api/fun-games/${id}/move`, { userId: who, move });
        if (!r.played) { fail(c, `a move was refused: ${JSON.stringify(move).slice(0, 80)}`); break; }
        movers.add(who);
        for (let i = 0; i < 20 && sa.game.updatedAt === was; i++) await pause(150);
        await pause(1500);
        for (let w = 0; w < watchers.length; w++) {
          const after = await board(watchers[w]);
          if (Buffer.compare(before[w], after) === 0) fail(c, `screen ${w} did not show ${who}'s move`);
        }
        if (way === 'own' && sb.game?.updatedAt !== sa.game.updatedAt) fail(c, 'the other screen has another state');
        if (kind === 'pairs' && plays[1]) { // a pair is two flips; the turn then passes
          await post(`/api/fun-games/${id}/move`, { userId: plays[1][0], move: plays[1][1] }); await pause(1600);
        }
      }
      if (movers.size < 2) fail(c, `only ${movers.size} kid(s) moved`);
      if (kind === 'words') { // a long found list must not break the layout
        for (let i = 0; i < 30; i++) {
          const s = sa.game.state; s.playerIds = sa.game.playerIds;
          const [who, move] = PLAYS.words(s, new Set())[0] ?? [];
          if (!move?.letters) break;
          await post(`/api/fun-games/${id}/move`, { userId: ids[i % 2], move }); await pause(120);
        }
        await pause(1800);
      }
      for (const k of watchers) {
        for (const m of await layout(k.page)) fail(c, m);
      }
      await a.shot(`${kind}-${way}-${size.width}-a`);
      if (b) await b.shot(`${kind}-${way}-${size.width}-b`);
      for (const e of errors) fail(c, `page error: ${e}`);
      await fetch(`${API}/api/fun-games/${id}`, { method: 'DELETE' });
    } catch (e) {
      fail(c, `threw: ${e.message.split('\n')[0]}`);
    } finally {
      for (const k of kids) await k.finish().catch(() => {});
    }
    console.log(failures.some(f => f.startsWith(c)) ? 'bad ' : 'ok  ', c);
  }
}
console.log(failures.length ? `${failures.length} failure(s)` : 'all games played both ways');
process.exit(failures.length ? 1 : 0);
