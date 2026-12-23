// #181 «a tablet for each kid»: two tablets (one per kid), a shared screen and a parent's phone, each its own browser
// (so its own cookie). A parent sets the PINs on the phone; each kid logs in on her tablet and sees only hers; a wrong
// PIN shakes; the parents' page asks for the parents' PIN on her tablet; only a parent logs a tablet out, from the phone.
// Needs the dev stack with NO PINs set yet (it sets them, and removes the parents' PIN at the end).
//   APP=http://localhost:5173 API=http://localhost:3000 tools/evidence/record.sh tools/evidence/scenarios/kid-devices.mjs .evidence/181
import { start, pause, APP } from '../kit.mjs';

const PARENT = '1234', KIDS = { u1: '1111', u2: '2222' };
const kidName = async () => (await (await fetch(`${process.env.API ?? 'http://localhost:3000'}/api/admin/data`)).json()).users;

const users = await kidName();
const [first, second] = users;

// The parent's phone (iPhone 13 in WebKit, the page is phone-first)
const phone = await start('phone', { browser: 'webkit', device: 'iPhone 13' });
await phone.page.goto(`${APP}/parent?view=settings`);
await pause(1500);
const section = phone.page.locator('section.p-section', { has: phone.page.locator('h2', { hasText: 'Συσκευές & PIN' }) });
await section.scrollIntoViewIfNeeded();
const setPin = async (title, pin) => {
  const row = section.locator('li.p-pin-row', { hasText: title });
  await row.getByRole('button', { name: /Ορισμός|Αλλαγή/ }).click();
  await row.locator('input').fill(pin);
  await row.getByRole('button', { name: 'Αποθήκευση' }).click();
  await pause(900);
};
await phone.caption('Parent phone: no PIN yet, every device is open');
await phone.shot('01-phone-no-pins');
await setPin('PIN γονιών', PARENT);
await phone.page.goto(`${APP}/parent?view=settings`);
await pause(1500);
await section.scrollIntoViewIfNeeded();
await setPin(first.name, KIDS.u1);
await setPin(second.name, KIDS.u2);
await phone.caption('PINs set: parents’ and each kid’s');
await phone.shot('02-phone-pins');

// Her tablet: the login, a wrong PIN, then hers only
const typePin = async (page, pin) => { for (const d of pin) await page.locator('.pinpad-key', { hasText: new RegExp(`^${d}$`) }).click(); await pause(150); };
const tablet1 = await start('tablet-1', { size: { width: 1280, height: 800 } });
await tablet1.page.goto(APP + '/');
await pause(1800);
await tablet1.caption('A device not logged in: who are you?');
await tablet1.shot('03-login-1280x800');
await tablet1.page.getByRole('button', { name: first.name }).click();
await pause(500);
await tablet1.shot('04-keypad-1280x800');
await typePin(tablet1.page, '9999');
await pause(300);
await tablet1.caption('A wrong PIN shakes and says so');
await tablet1.shot('05-wrong-pin');
await pause(900);
await typePin(tablet1.page, KIDS.u1);
await pause(1500);
const overlay = tablet1.page.locator('.interaction-overlay');
if (await overlay.count()) await overlay.click();
await pause(800);
await tablet1.caption('Her device: only her picture, only her things');
await tablet1.shot('06-her-home-1280x800');
const docks = await tablet1.page.locator('.dock-item').count();
console.log('dock items on her device:', docks);

const tablet2 = await start('tablet-2', { size: { width: 800, height: 480 }, video: false });
await tablet2.page.goto(APP + '/');
await pause(1800);
await tablet2.shot('07-login-800x480');
await tablet2.page.getByRole('button', { name: second.name }).click();
await pause(500);
await tablet2.shot('08-keypad-800x480');
await typePin(tablet2.page, KIDS.u2);
await pause(1500);
const o2 = tablet2.page.locator('.interaction-overlay');
if (await o2.count()) await o2.click();
await pause(800);
await tablet2.shot('09-her-home-800x480');

const small = await start('small', { size: { width: 390, height: 844 }, video: false });
await small.page.goto(APP + '/');
await pause(1800);
await small.shot('10-login-390x844');
await small.page.getByRole('button', { name: first.name }).click();
await pause(500);
await small.shot('11-keypad-390x844');
await small.finish();

// Her tablet on /parent: the parents' PIN opens it for a while, the tablet stays hers
await tablet1.page.goto(APP + '/parent?view=settings');
await pause(1500);
await tablet1.caption('/parent on her tablet asks the parents’ PIN');
await tablet1.shot('12-parent-asks-pin');
await typePin(tablet1.page, PARENT);
await pause(1500);
await tablet1.caption('Unlocked for 15 minutes: every kid, the tablet stays hers');
await tablet1.shot('13-parent-unlocked');
await tablet1.page.goto(APP + '/');
await pause(1800);
await tablet1.shot('14-back-hers');

// The shared screen: «Όλα τα παιδιά», the parents’ PIN
const shared = await start('shared', { video: false });
await shared.page.goto(APP + '/');
await pause(1800);
await shared.page.getByRole('button', { name: 'Όλα τα παιδιά' }).click();
await pause(500);
await typePin(shared.page, PARENT);
await pause(1500);
const o3 = shared.page.locator('.interaction-overlay');
if (await o3.count()) await o3.click();
await pause(800);
await shared.shot('15-shared-screen');
await shared.finish();

// The phone lists the devices; only a parent logs one out
await phone.page.goto(`${APP}/parent?view=settings`);
await pause(1800);
await section.scrollIntoViewIfNeeded();
await phone.caption('The devices: whose, what, last seen, and Έξοδος');
await phone.shot('16-phone-devices');
await section.locator('li', { hasText: first.name }).filter({ hasText: 'Έξοδος' }).getByRole('button', { name: 'Έξοδος' }).click();
await pause(400);
await section.locator('li', { hasText: first.name }).filter({ hasText: 'Σίγουρα' }).getByRole('button', { name: 'Σίγουρα;' }).click();
await pause(2000);
await tablet1.caption('A parent logged her tablet out: it is at the login again');
await tablet1.shot('17-tablet-logged-out');

// Clean up: remove the parents’ PIN (as a parent device) and the kids’ PINs, everything is as before
await phone.page.goto(`${APP}/parent?view=settings`);
await pause(1500);
await section.scrollIntoViewIfNeeded();
for (const title of [first.name, second.name, 'PIN γονιών']) {
  const row = section.locator('li.p-pin-row', { hasText: title });
  await row.getByRole('button', { name: 'Διαγραφή' }).click();
  await row.getByRole('button', { name: 'Σίγουρα;' }).click();
  await pause(600);
}
await phone.finish(); await tablet1.finish(); await tablet2.finish();
