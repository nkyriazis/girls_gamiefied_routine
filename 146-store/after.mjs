// #146 slice 2 (store): every place a purchase, a gift, a reward and the kid's history are named, on the kids'
// screens with the owl's lines aloud, and on the parents' page; and, off screen, the routes, the STATE and snapshot
// keys and the log entries they go by. The same scenario plays before and after the rename: it finds widgets by
// the help anchors of either name and by what they show, and sets its scene through whichever routes answer
// (/api/purchases and /api/gifts after, /api/spendings and /api/transfers before).
// after.mjs is before.mjs played one part at a time (the owner's note: every size shows the same records), by
//   .evidence/146-store/play.sh            (writes only.txt, resets the scene with reset.js, records each part)
// A part: kiosk, 800x480, 390x844 (her screen), parent-390x844, parent-kiosk, or server (the names off screen).
// Each writes after-texts-<part>.json; play.sh's last step merges them into after-texts.json.
import fs from 'node:fs';
import { start, pause, APP } from '../../tools/evidence/kit.mjs';

const OUT = process.env.OUT ?? 'after';
const ONLY = fs.readFileSync('only.txt', 'utf8').trim();
const SIZES = [
  { name: 'kiosk', size: { width: 1280, height: 800 } },
  { name: '800x480', size: { width: 800, height: 480 } },
  { name: '390x844', size: { width: 390, height: 844 } },
];
// Either name of each widget's help anchor
const any = (...names) => names.map(n => `[data-help="${n}"]`).join(', ');
const GIVE = any('store.give', 'store.gift');
const HISTORY = any('store.activity', 'store.history');
const HISTORY_LIST = any('activity.list', 'history.list');
const GIFT_TO = any('transfer.to', 'gift.to');
const flat = s => (s ?? '').replace(/\s+/g, ' ').trim();

// The routes, through the dev server's proxy: the new one if it answers, else the old one
const api = async (method, paths, body) => {
  for (const path of paths) {
    const res = await fetch(`${APP}/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
    if (res.status !== 404) return { path, status: res.status, body: await res.json().catch(() => null) };
  }
  throw new Error(`no route answered: ${paths.join(' or ')}`);
};
const results = { routes: [] };
// A purchase waiting, one handed over, a gift to u1 and one from u1 waiting
const scene = async () => {
  // Enough stars for it all, whatever the run before left
  for (const kid of ['u1', 'u2']) await api('POST', [`/users/${kid}/stars`], { amount: 100 });
  const buy = rewardId => api('POST', ['/purchases', '/spendings'], { userId: 'u1', rewardId });
  const given = await buy('rew-tv');
  const handed = await api('PUT', [`/purchases/${given.body.id}`, `/spendings/${given.body.id}`], { status: 'done' });
  const waiting = await buy('rew-sweet');
  const toHer = await api('POST', ['/gifts', '/transfers'], { fromUserId: 'u2', toUserId: 'u1', amount: 5 });
  const fromHer = await api('POST', ['/gifts', '/transfers'], { fromUserId: 'u1', toUserId: 'u2', amount: 10 });
  // After only: a gift a parent approved, which her history now lists under «Έγιναν» (before.mjs's popup listed
  // no done gift, whatever the scene)
  const approved = await api('POST', ['/gifts'], { fromUserId: 'u2', toUserId: 'u1', amount: 3 });
  const decided = await api('PUT', [`/gifts/${approved.body.id}`], { action: 'approve' });
  for (const r of [given, handed, waiting, toHer, fromHer, approved, decided]) results.routes.push(`${r.path.replace(/[0-9a-f-]{36}/, ':id')} → ${r.status}`);
};
// The scene was reset before this part (play.sh): every part starts from the same records
await api('POST', ['/help/reset'], {});
if (ONLY !== 'server') await scene();

for (const { name, size } of SIZES.filter(s => s.name === ONLY)) {
  const kiosk = name === 'kiosk';
  const { page, caption, tap, listen, open, shot, finish, log } = await start(`${OUT}-${name}`, { size });
  const r = results[name] = {};
  const next = () => page.locator('.driver-popover-next-btn');
  const bubble = async () => flat(await page.locator('.driver-popover').innerText().catch(() => ''));
  // Plays the open tour bubble by bubble, listening to each, and keeps what each bubble said
  const readTour = async (said, shotAs) => {
    await page.locator('.driver-popover').waitFor({ timeout: 5000 }).catch(() => {});
    for (let i = 0; i < 20; i++) {
      await listen(400);
      const b = await bubble();
      if (!b) return;
      said.push(b);
      if (shotAs) await shot(`${shotAs}-${i + 1}`);
      if (!(await next().count())) return;
      await next().click();
    }
  };
  const owl = page.locator('.help-btn').last();
  const closeTour = async () => {
    await page.keyboard.press('Escape'); await pause(600);
    if (await page.locator('.driver-popover').count()) { await page.locator('.driver-popover-close-btn').click().catch(() => {}); await pause(600); }
  };
  // A popup closes on its own ✕
  const closePopup = async within => { await tap(page.locator(within).first().getByRole('button', { name: '✕' }), 800); };

  await open();
  await caption(`${size.width}×${size.height}: Ηλέκτρα’s own screen, from her picture`);
  await tap(page.locator('.dock-item .dock-avatar').first(), 1500);
  r.store = flat(await page.locator('.store-card').innerText());
  await shot(`${OUT}-${name}-store`);
  // The rewards' heading and buttons, in sight on a phone (the exercises come first there)
  const header = page.locator(GIVE).first();
  await header.scrollIntoViewIfNeeded(); await pause(500);
  await shot(`${OUT}-${name}-store-rewards`);

  if (kiosk) {
    await caption('The owl’s tour of her screen, every bubble aloud');
    await tap(owl, 600);
    r.storeTour = [];
    await readTour(r.storeTour, `${OUT}-${name}-owl-store`);
    log('store tour:', JSON.stringify(r.storeTour));
    await closeTour();
  }

  await caption('«📋»: her purchases and gifts, waiting and done');
  await tap(page.locator(HISTORY).first(), 1200);
  r.history = flat(await page.locator(HISTORY_LIST).first().innerText());
  await shot(`${OUT}-${name}-history`);
  // Every row can be reached: the list scrolls to its last one
  const list = page.locator('.history-scroll');
  if (await list.count()) {
    r.historyScroll = await list.evaluate(e => ({ height: e.clientHeight, content: e.scrollHeight }));
    await list.evaluate(e => e.scrollTo(0, e.scrollHeight)); await pause(600);
    await shot(`${OUT}-${name}-history-end`);
    await list.evaluate(e => e.scrollTo(0, 0)); await pause(300);
  }
  if (kiosk) {
    await caption('The popup’s tour, aloud');
    await tap(owl, 600);
    r.historyTour = [];
    await readTour(r.historyTour, `${OUT}-${name}-owl-history`);
    await closeTour();
  }
  await closePopup(HISTORY_LIST);

  await caption('«🎁»: giving stars to the other kid');
  await tap(page.locator(GIVE).first(), 1200);
  const form = page.locator(GIFT_TO).first().locator('xpath=ancestor::*[contains(@class, "popup") or contains(@class, "dialog")][1]');
  r.giftForm = flat(await form.innerText().catch(() => page.locator('body').innerText()));
  await shot(`${OUT}-${name}-gift`);
  r.amountButtons = await page.locator('.amount-btn').evaluateAll(bs => bs.map(b => { const x = b.getBoundingClientRect(); return `${Math.round(x.width)}×${Math.round(x.height)}`; }));
  if (kiosk) {
    await caption('The gift form’s tour, aloud');
    await tap(owl, 600);
    r.giftTour = [];
    await readTour(r.giftTour, `${OUT}-${name}-owl-gift`);
    await closeTour();
  }
  await caption('She sends ⭐ 1 to Ιφιγένεια');
  await page.locator(GIFT_TO).first().locator("select").selectOption('u2'); await pause(500);
  await tap(page.getByRole('button', { name: /Στείλε/ }), 700);
  r.giftSent = flat(await page.locator('body').innerText()).match(/🎉.{0,80}/)?.[0] ?? null;
  await shot(`${OUT}-${name}-gift-sent`);
  await pause(2200);
  await finish();
}

// The parents' page, phone first: the inbox's two cards and their toasts, the rewards in Ρυθμίσεις, Ιστορικό
for (const { name, size } of [SIZES[2], SIZES[0]].filter(s => `parent-${s.name}` === ONLY)) {
  const { page, caption, tap, shot, finish } = await start(`${OUT}-parent-${name}`, { size });
  const r = results[`parent-${name}`] = {};
  const toast = async () => { await pause(500); return flat(await page.locator('[role="status"], .p-toast, .p-feedback').first().innerText().catch(() => '')); };
  await page.goto(`${APP}/parent`); await pause(1800);
  await caption('Σήμερα: a gift and a purchase wait for a parent');
  r.inbox = flat(await page.locator('main').innerText()).slice(0, 1500);
  const giftCard = page.locator('.p-inbox-card').filter({ hasText: '→' }).first();
  await giftCard.scrollIntoViewIfNeeded(); await pause(400);
  await shot(`${OUT}-parent-${name}-inbox`);
  const purchaseCard = page.locator('.p-inbox-card').filter({ hasText: 'Γλυκό' }).first();
  await purchaseCard.scrollIntoViewIfNeeded(); await pause(400);
  await shot(`${OUT}-parent-${name}-inbox-purchase`);
  await caption('«Έγκριση» on the gift: the toast');
  await tap(giftCard.getByRole('button', { name: 'Έγκριση' }), 300);
  r.giftToast = await toast();
  await shot(`${OUT}-parent-${name}-gift-toast`);
  await pause(3500);
  await caption('«Δόθηκε» on the purchase: the toast');
  await tap(purchaseCard.getByRole('button', { name: 'Δόθηκε' }), 300);
  r.purchaseToast = await toast();
  await shot(`${OUT}-parent-${name}-purchase-toast`);

  await caption('Ρυθμίσεις: what the kids can buy');
  await page.goto(`${APP}/parent?view=settings`); await pause(1800);
  r.tabs = flat(await page.locator('nav').first().innerText().catch(() => ''));
  const head = page.getByRole('heading', { name: /Δώρα|Ανταμοιβές/ }).first();
  await head.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -12)); await pause(500);
  r.rewards = flat(await head.locator('xpath=ancestor::section[1]').innerText().catch(() => ''));
  await shot(`${OUT}-parent-${name}-rewards`);

  await caption('Ιστορικό: the purchases and gifts decided');
  await page.goto(`${APP}/parent?view=history`); await pause(2000);
  r.history = flat(await page.locator('main').innerText()).slice(0, 1200);
  await shot(`${OUT}-parent-${name}-history`);
  await finish();
}

// Off screen: the names the server goes by. The snapshot's keys, the history's kinds, the log's entries, the old routes
if (ONLY === 'server') {
results.oldRoutes = [];
for (const [method, path, body] of [['POST', '/spendings', { userId: 'u1', rewardId: 'rew-sweet' }], ['PUT', '/spendings/x', { status: 'done' }],
  ['POST', '/transfers', { fromUserId: 'u1', toUserId: 'u2', amount: 1 }], ['PUT', '/transfers/x', { action: 'approve' }]]) {
  const res = await fetch(`${APP}/api${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  results.oldRoutes.push(`${method} /api${path} → ${res.status}`);
}
const snapshot = await (await fetch(`${APP}/api/admin/state`)).json();
results.snapshotKeys = Object.keys(snapshot);
const history = await (await fetch(`${APP}/api/history?limit=12`)).json();
results.historyKinds = [...new Set(history.entries.map(e => `${e.kind}: ${Object.keys(e).filter(k => k !== 'kind' && k !== 'at').join(', ')}`))];
const logs = await (await fetch(`${APP}/api/debug/logs`)).json();
results.logEntries = [...new Set(logs.filter(l => /SPEND|TRANSFER|PURCHASE|GIFT/.test(l.type)).map(l => `${l.type} ${Object.keys(l.details).join(',')}`))];
}
fs.writeFileSync(`${OUT}-texts-${ONLY}.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
