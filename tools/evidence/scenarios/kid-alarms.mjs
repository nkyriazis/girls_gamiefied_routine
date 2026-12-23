// #181 part 2 «each kid stops her own alarm»: one alarm for both kids, two tablets (one per kid) and a shared screen.
// Her routine is on screen when the alarm comes (it takes her slot). She stops it on her tablet: it goes on ringing on
// the other tablet, the shared screen's card names only the other kid and the first kid's routine is back beside it,
// and the flow waits. The other kid stops hers: the flow moves on. A shared screen's «Εντάξει!» still ends it for both.
// Needs a dev stack with no PINs set; it adds a flow `wake-both` to data.json and takes it out again at the end.
//   APP=http://localhost:5190 API=http://localhost:5190 tools/evidence/record.sh tools/evidence/scenarios/kid-alarms.mjs .evidence/181
import { start, pause, APP, API } from '../kit.mjs';

const PARENT = '1234', KIDS = { u1: '1111', u2: '2222' };
const json = async (path, init) => (await fetch(API + path, init)).json();
const original = await fetch(API + '/api/admin/data');
const data = await original.json();
data.flows = data.flows.filter(f => f.id !== 'wake-both'); // an earlier run's, if it stopped half way
const [first, second] = data.users;
const wake = { id: 'wake-both', steps: [{ type: 'alarm', props: { title: 'Ώρα για ξύπνημα!', message: 'Καλημέρα!', icon: '⏰' } },
  { type: 'parallel', actions: [{ type: 'routine', kidRoutineId: 'u1-assign-morning' }, { type: 'routine', kidRoutineId: 'u2-assign-morning' }] }] };
const save = body => fetch(`${API}/api/admin/data?source=advanced`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
await save({ ...data, flows: [...data.flows.filter(f => f.id !== wake.id), wake] });
const push = id => fetch(`${API}/api/hooks/push`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });

// A parent device sets the PINs (the first PIN turns the devices on)
const phone = await start('phone', { browser: 'webkit', device: 'iPhone 13', video: false });
await phone.page.goto(`${APP}/parent`);
const set = (path, pin) => phone.page.request.put(APP + path, { data: { pin } });
await set('/api/pins/parent', PARENT);
await set(`/api/pins/kids/${first.id}`, KIDS.u1);
await set(`/api/pins/kids/${second.id}`, KIDS.u2);

const typePin = async (page, pin) => { for (const d of pin) await page.locator('.pinpad-key', { hasText: new RegExp(`^${d}$`) }).click(); await pause(150); };
const login = async (page, name, pin) => {
  await page.goto(APP + '/'); await pause(1800);
  await page.getByRole('button', { name }).click(); await pause(400);
  await typePin(page, pin); await pause(1500);
  const o = page.locator('.interaction-overlay'); if (await o.count()) await o.click();
  await pause(600);
};
const t1 = await start('tablet-1', { size: { width: 1280, height: 800 }, video: false });
const t2 = await start('tablet-2', { size: { width: 1280, height: 800 }, video: false });
const shared = await start('shared', { size: { width: 1280, height: 800 }, video: false });
await login(t1.page, first.name, KIDS.u1);
await login(t2.page, second.name, KIDS.u2);
await shared.page.goto(APP + '/'); await pause(1800);
await shared.page.getByRole('button', { name: 'Όλα τα παιδιά' }).click(); await pause(400);
await typePin(shared.page, PARENT); await pause(1500);
const o = shared.page.locator('.interaction-overlay'); if (await o.count()) await o.click();

// Her routine is on screen when the alarm for both comes
await push('u1-assign-morning'); await pause(1500);
await t1.shot('01-her-routine'); 
await push('wake-both'); await pause(2000);
await t1.shot('02-tablet-1-alarm-over-her-routine');
await t2.shot('03-tablet-2-alarm');
await shared.shot('04-shared-both-named');

const dismiss = page => page.locator('.btn-dismiss-global').click();
await dismiss(t1.page); await pause(2000);
await t1.shot('05-tablet-1-after-her-dismissal');
await t2.shot('06-tablet-2-still-rings');
await shared.shot('07-shared-names-the-other-her-routine-back');
const left = (await json('/api/debug/logs')).filter(l => l.type === 'ALARM_DISMISSED').map(l => l.details.userId);
console.log('dismissals logged (newest first):', left);

await dismiss(t2.page); await pause(2200);
await t2.shot('08-tablet-2-her-routine-starts');
await shared.shot('09-shared-flow-moved-on');

// A shared screen's «Εντάξει!» still ends an alarm for everyone
await push('wake-both'); await pause(1800);
await dismiss(shared.page); await pause(2000);
await t1.shot('10-shared-dismissal-ended-it-for-both-tablet-1');
await t2.shot('11-shared-dismissal-ended-it-for-both-tablet-2');

// Clean up: the flow out, the PINs out (as the parent device)
await save(data);
await phone.page.request.delete(APP + '/api/pins/kids/' + first.id);
await phone.page.request.delete(APP + '/api/pins/kids/' + second.id);
await phone.page.request.delete(APP + '/api/pins/parent');
for (const s of [phone, t1, t2, shared]) await s.finish();
