// #181 part 3 «turns in the group game»: two kid tablets and a shared screen in the same game. On her tablet she
// answers only on her turn: while the other plays the question is readable, the answers can't be pressed and a line says
// who plays; her turn comes with one sound. At the end «Επιστροφή στο Ταμπλό» takes the results off her tablet only;
// on the shared screen it closes them for all. Also at 800x480 and 390x844.
// Needs a dev stack with no PINs set (it sets and removes them).
//   docker run ... -e APP=http://localhost:5190 -e API=http://localhost:5190 ... node scenarios/kid-game-turns.mjs
import { start, pause, APP, API } from '../kit.mjs';

const PARENT = '1234', KIDS = { u1: '1111', u2: '2222' };
const json = async (path, init) => (await fetch(API + path, init)).json();
const post = (path, body) => fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const users = (await json('/api/admin/data')).users;
const [first, second] = users;
// A routine left on screen by an earlier scenario would cover the game: close what is open (a closed one is a no-op)
// and so would a game left by one (its results show one at a time, the newest first)
for (const g of (await json('/api/admin/state')).groupGames ?? []) if (!g.dismissedAt) await fetch(`${API}/api/group-games/${g.id}`, { method: 'DELETE' });
for (const run of (await json('/api/admin/state')).routineRuns ?? []) await post(`/api/routine-runs/${run.id}/close`, {});

const phone = await start('phone', { browser: 'webkit', device: 'iPhone 13', video: false });
await phone.page.goto(`${APP}/parent`);
const set = (path, pin) => phone.page.request.put(APP + path, { data: { pin } });
await set('/api/pins/parent', PARENT);
await set(`/api/pins/kids/${first.id}`, KIDS.u1);
await set(`/api/pins/kids/${second.id}`, KIDS.u2);

const typePin = async (page, pin) => { for (const d of pin) await page.locator('.pinpad-key', { hasText: new RegExp(`^${d}$`) }).click(); await pause(150); };
const heard = page => page.addInitScript(() => { window.__sfx = []; addEventListener('sfx', e => window.__sfx.push(e.detail.name)); });
const login = async (s, name, pin) => {
  await heard(s.page);
  await s.page.goto(APP + '/'); await pause(1800);
  await s.page.getByRole('button', { name }).click(); await pause(400);
  await typePin(s.page, pin); await pause(1500);
  const o = s.page.locator('.interaction-overlay'); if (await o.count()) await o.click();
  await pause(600);
};
const t1 = await start('tablet-1', { size: { width: 1280, height: 800 }, video: false });
const t2 = await start('tablet-2', { size: { width: 1280, height: 800 }, video: false });
const t2s = await start('tablet-2-small', { size: { width: 800, height: 480 }, video: false });
const t2p = await start('tablet-2-phone', { size: { width: 390, height: 844 }, video: false });
const shared = await start('shared', { size: { width: 1280, height: 800 }, video: false });
await login(t1, first.name, KIDS.u1);
await login(t2, second.name, KIDS.u2);
await login(t2s, second.name, KIDS.u2);
await login(t2p, second.name, KIDS.u2);
await heard(shared.page);
await shared.page.goto(APP + '/'); await pause(1800);
await shared.page.getByRole('button', { name: 'Όλα τα παιδιά' }).click(); await pause(400);
await typePin(shared.page, PARENT); await pause(1500);
const o = shared.page.locator('.interaction-overlay'); if (await o.count()) await o.click();

const cats = (await json('/api/exercises/categories')).map(c => c.id);
const game = await (await post('/api/group-games', { playerIds: [first.id, second.id], categories: cats, totalRounds: 1, questionsPerRound: 2 })).json();
console.log('game', game.id, game.exerciseIds);
await pause(2500);
const sfx = async s => s.page.evaluate(() => window.__sfx);
const pressable = async s => s.page.evaluate(() => {
  const box = document.querySelector('.renderer-container');
  if (!box) return null;
  const r = box.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(40, r.height / 2));
  return { inert: box.hasAttribute('inert'), hitInside: !!hit && box.contains(hit) };
});

await t1.shot('01-tablet-1-her-turn');
await t2.shot('02-tablet-2-waits');
await t2s.shot('03-tablet-2-waits-800x480');
await t2p.shot('04-tablet-2-waits-390x844');
await shared.shot('05-shared-as-before');
console.log('answer area on the waiting tablet:', await pressable(t2), 'on hers:', await pressable(t1), 'shared:', await pressable(shared));
console.log('sounds before any answer:', await sfx(t1), await sfx(t2));

let ids = game.exerciseIds, answers = 0;
const answer = async (userId, n) => { const r = await (await post(`/api/group-games/${game.id}/answer`, { userId, exerciseId: ids[n], answer: 0 })).json(); answers++; return r; };
await answer(first.id, 0); await pause(2500);          // her answer: the turn goes to the other kid
await t2.shot('06-tablet-2-her-turn');
await t2s.shot('07-tablet-2-her-turn-800x480');
await t2p.shot('08-tablet-2-her-turn-390x844');
await t1.shot('09-tablet-1-waits');
console.log('sounds after the turn passed: tablet-1', await sfx(t1), 'tablet-2', await sfx(t2), 'shared', await sfx(shared));
await answer(second.id, 0); await pause(2500);
await answer(first.id, 1); await pause(2500);
await answer(second.id, 1); await pause(3500);
await t1.shot('10-results-tablet-1');
await t2.shot('11-results-tablet-2');
console.log('sounds, whole game: tablet-1', await sfx(t1), 'tablet-2', await sfx(t2));

await t1.page.getByRole('button', { name: 'Επιστροφή στο Ταμπλό' }).click(); await pause(1500);
await t1.shot('12-tablet-1-results-taken-off-here');
await t2.shot('13-tablet-2-still-has-hers');
await shared.shot('14-shared-still-has-them');
await t1.page.reload(); await pause(2500);
console.log('after a reload tablet-1 shows results again:', await t1.page.locator('.results-screen').count());
await shared.page.getByRole('button', { name: 'Επιστροφή στο Ταμπλό' }).click(); await pause(1800);
await t2.shot('15-shared-closed-it-for-all-tablet-2');
console.log('tablet-2 results after the shared close:', await t2.page.locator('.results-screen').count());

await phone.page.request.delete(APP + '/api/pins/kids/' + first.id);
await phone.page.request.delete(APP + '/api/pins/kids/' + second.id);
await phone.page.request.delete(APP + '/api/pins/parent');
for (const s of [phone, t1, t2, t2s, t2p, shared]) await s.finish();
