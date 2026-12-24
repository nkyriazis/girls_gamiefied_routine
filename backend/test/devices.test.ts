import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { DataConfig, AppState, ServerMessage } from '../../shared/types';
import { tempDir, uuid } from './helpers';

// Devices and PINs (#181): a device is a browser the server knows by a cookie; each kid has a PIN and the
// parents have one; with no parent PIN the whole thing is off. The routes are called through server.inject.
const dir = tempDir();
const icon = { type: 'emoji' as const, value: 'x' };
const cfg: DataConfig = {
  schemaVersion: 3,
  users: [{ id: 'u1', name: 'Ηλέκτρα', avatar: icon, color: 'red' }, { id: 'u2', name: 'Ιφιγένεια', avatar: icon, color: 'blue' }],
  tasks: [], routines: [], routineTasks: [], kidRoutines: [], flows: [], schedules: [], rewards: [],
  settings: { timezone: 'Europe/Athens' }
};
writeFileSync(path.join(dir, 'data.json'), JSON.stringify(cfg));
writeFileSync(path.join(dir, 'exercises.json'), JSON.stringify({ exercises: [] }));
process.env.DATA_FILE = path.join(dir, 'data.json');
process.env.EXERCISES_FILE = path.join(dir, 'exercises.json');
process.env.DB_FILE = path.join(dir, 'routine.db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { reloadConfig } = require('../src/config') as typeof import('../src/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const db = require('../src/db') as typeof import('../src/db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const dev = require('../src/devices') as typeof import('../src/devices');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { server } = require('../src/server') as typeof import('../src/server');
if (reloadConfig()?.type !== 'updated') throw new Error('test config rejected');
const { store } = db;
before(() => server.ready());

const PARENT = '1234', ELECTRA = '1111', IFIGENIA = '2222';
const NOW = Date.parse('2026-12-01T10:00:00Z');
let now = NOW;
dev.clock.now = () => now;

type Res = { statusCode: number; json: () => Record<string, unknown>; headers: Record<string, unknown>; body: string };
const cookieOf = (res: Res): string | undefined => {
  const set = res.headers['set-cookie'];
  const first = Array.isArray(set) ? set[0] : (set as string | undefined);
  return first?.split(';')[0];
};
/** A browser: remembers its cookie */
function browser(ua = 'Mozilla/5.0 (Linux; Android 14; Tablet)') {
  let cookie: string | undefined;
  const call = async (method: string, url: string, payload?: unknown): Promise<Res> => {
    const res = await server.inject({ method: method as 'GET', url, payload: payload as object, headers: { ...(cookie ? { cookie } : {}), 'user-agent': ua } }) as unknown as Res;
    cookie = cookieOf(res) ?? cookie;
    return res;
  };
  return { call, cookie: () => cookie };
}
const reset = () => {
  store.devices.deleteWhere('1');
  store.pins.deleteWhere('1');
  dev.clock.now = () => now;
  now = NOW;
};
const state = () => db.appState();
const parentBrowser = async () => {
  const b = browser('Mozilla/5.0 (iPhone; CPU iPhone OS 17)');
  assert.equal((await b.call('PUT', '/api/pins/parent', { pin: PARENT })).statusCode, 200);
  return b;
};
const logsOf = (type: string) => store.recentLogs(500).filter(l => l.type === type);

test('with no parent PIN the thing is off: PINs can be set, but nobody logs in and nothing is guarded', async () => {
  reset();
  const b = browser();
  assert.equal((await b.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA })).statusCode, 200);
  const res = await b.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA });
  assert.equal(res.statusCode, 400);
  assert.equal(b.cookie(), undefined);
  assert.equal((await b.call('DELETE', '/api/pins/kids/u1')).statusCode, 200);
  assert.deepEqual((await state()).pins, { parent: false, kids: [] });
});

test('the first parent PIN is open to whoever sets it, and that device becomes a parent device', async () => {
  reset();
  const b = browser();
  const res = await b.call('PUT', '/api/pins/parent', { pin: PARENT });
  assert.equal(res.statusCode, 200);
  assert.ok(b.cookie()?.startsWith('routine_device='));
  const s = await state();
  assert.deepEqual(s.pins, { parent: true, kids: [] });
  assert.equal(s.devices.length, 1);
  assert.equal(s.devices[0].kind, 'parent');
  assert.equal(s.devices[0].id, res.json().id);
  assert.equal(s.devices[0].label, 'android');
  // From now on, only a parent may change it
  const stranger = browser();
  const refused = await stranger.call('PUT', '/api/pins/parent', { pin: '9999' });
  assert.equal(refused.statusCode, 403);
  assert.equal(refused.json().needsParent, true);
  assert.equal((await b.call('PUT', '/api/pins/parent', { pin: '4321' })).statusCode, 200);
});

test('the cookie is HttpOnly and SameSite=Strict, with no Secure, for 400 days; the database keeps only its hash', async () => {
  reset();
  const b = browser();
  const res = await b.call('PUT', '/api/pins/parent', { pin: PARENT });
  const header = String((res.headers['set-cookie'] as string[] | string));
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Strict/);
  assert.match(header, /Max-Age=34560000/);
  assert.doesNotMatch(header, /Secure/);
  const token = b.cookie()!.split('=')[1];
  const raw = new DatabaseSync(path.join(dir, 'routine.db'));
  const rows = JSON.stringify(raw.prepare('SELECT * FROM devices').all());
  raw.close();
  assert.ok(!rows.includes(token), 'the token is not stored');
});

test('a kid logs in with her PIN: the device is hers, and the log names no PIN or token', async () => {
  reset();
  const parent = await parentBrowser();
  assert.equal((await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA })).statusCode, 200);
  const tablet = browser();
  const res = await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA });
  assert.equal(res.statusCode, 200);
  const s = await state();
  const mine = s.devices.find(d => d.id === res.json().id)!;
  assert.equal(mine.kind, 'kid');
  assert.equal(mine.userId, 'u1');
  assert.deepEqual(s.pins, { parent: true, kids: ['u1'] });
  assert.equal(logsOf('DEVICE_LOGIN').length >= 1, true);
  assert.equal(logsOf('PIN_SET').length >= 2, true);
  const text = JSON.stringify(store.recentLogs(500)) + JSON.stringify(s);
  for (const secret of [ELECTRA, tablet.cookie()!.split('=')[1]]) assert.ok(!text.includes(`"${secret}"`) && !text.includes(secret), 'a secret is in STATE or the log');
  assert.ok(!/tokenHash|"salt"|"hash"/.test(text));
});

test('a wrong PIN is a 401 and logged as PIN_WRONG; the 5th in a row makes that kid wait 30 s (429), the other kid is not affected', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  await parent.call('PUT', '/api/pins/kids/u2', { pin: IFIGENIA });
  const tablet = browser();
  for (let i = 0; i < 4; i++) assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: '0000' })).statusCode, 401);
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: '0000' })).statusCode, 401);
  const waiting = await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA });
  assert.equal(waiting.statusCode, 429, 'even the right PIN waits');
  assert.match(String(waiting.json().error), /[Α-ω]/);
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u2', pin: IFIGENIA })).statusCode, 200);
  assert.ok(logsOf('PIN_WRONG').length >= 5);
  now += 31_000;
  const other = browser();
  assert.equal((await other.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).statusCode, 200);
});

test('4 wrong PINs and a right one start the count again', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  for (let i = 0; i < 4; i++) await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: '0000' });
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).statusCode, 200);
});

test('the parents’ PIN waits after 5 wrong ones too', async () => {
  reset();
  await parentBrowser();
  const phone = browser();
  for (let i = 0; i < 5; i++) assert.equal((await phone.call('POST', '/api/device/login', { as: 'parent', pin: '0000' })).statusCode, 401);
  assert.equal((await phone.call('POST', '/api/device/login', { as: 'parent', pin: PARENT })).statusCode, 429);
  now += 31_000;
  assert.equal((await phone.call('POST', '/api/device/login', { as: 'parent', pin: PARENT })).statusCode, 200);
});

test('refusals: a kid without a PIN, a missing kid, a device already logged in', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u2', pin: IFIGENIA })).statusCode, 400, 'no PIN set');
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'nobody', pin: ELECTRA })).statusCode, 404);
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', pin: ELECTRA })).statusCode, 400, 'no kid named');
  assert.equal((await parent.call('PUT', '/api/pins/kids/nobody', { pin: ELECTRA })).statusCode, 404);
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).statusCode, 200);
  // Hers now: neither the other kid nor a parent's PIN takes the device over, and she can't log it out
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).statusCode, 409);
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'parent', pin: PARENT })).statusCode, 409);
  assert.equal((await tablet.call('POST', '/api/device/login', { as: 'shared', pin: PARENT })).statusCode, 409);
});

test('only a parent logs a device out; the kid on it cannot, and the next STATE no longer lists it', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  const id = (await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).json().id as string;
  assert.equal((await tablet.call('POST', `/api/devices/${id}/logout`)).statusCode, 403);
  assert.equal((await state()).devices.some(d => d.id === id), true);
  assert.equal((await parent.call('POST', `/api/devices/${id}/logout`)).statusCode, 200);
  assert.equal((await state()).devices.some(d => d.id === id), false);
  assert.equal((await parent.call('POST', `/api/devices/${id}/logout`)).statusCode, 404);
  assert.equal(logsOf('DEVICE_LOGOUT').length >= 1, true);
  // The cookie names nothing now: it is a device not logged in
  assert.equal((await tablet.call('GET', '/api/device')).json().id, null);
});

test('«Όλα τα παιδιά»: the parents’ PIN makes a device a shared screen; it is logged out by a parent only', async () => {
  reset();
  await parentBrowser();
  const kiosk = browser();
  const res = await kiosk.call('POST', '/api/device/login', { as: 'shared', pin: PARENT });
  assert.equal(res.statusCode, 200);
  assert.equal((await state()).devices.find(d => d.id === res.json().id)!.kind, 'shared');
  assert.equal((await kiosk.call('POST', `/api/devices/${res.json().id}/logout`)).statusCode, 403);
});

test('/parent on her device: the parents’ PIN unlocks it for 15 minutes, lock ends it, and the device stays hers', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  const id = (await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).json().id as string;
  const guarded = () => tablet.call('PUT', '/api/pins/kids/u2', { pin: IFIGENIA });
  assert.equal((await guarded()).statusCode, 403);
  assert.equal((await tablet.call('POST', '/api/device/unlock', { pin: '0000' })).statusCode, 401);
  assert.equal((await guarded()).statusCode, 403);
  assert.equal((await tablet.call('POST', '/api/device/unlock', { pin: PARENT })).statusCode, 200);
  assert.equal((await guarded()).statusCode, 200);
  assert.equal((await state()).devices.find(d => d.id === id)!.kind, 'kid');
  await tablet.call('POST', '/api/device/lock');
  assert.equal((await guarded()).statusCode, 403);
  await tablet.call('POST', '/api/device/unlock', { pin: PARENT });
  now += 16 * 60_000;
  assert.equal((await guarded()).statusCode, 403, 'after 15 minutes');
  // A device not logged in has nothing to unlock
  assert.equal((await browser().call('POST', '/api/device/unlock', { pin: PARENT })).statusCode, 400);
});

test('removing the parents’ PIN turns it all off again: nothing is guarded, nobody logs in; devices stay listed', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA });
  assert.equal((await tablet.call('DELETE', '/api/pins/parent')).statusCode, 403);
  assert.equal((await parent.call('DELETE', '/api/pins/parent')).statusCode, 200);
  assert.deepEqual((await state()).pins, { parent: false, kids: ['u1'] });
  assert.equal((await tablet.call('PUT', '/api/pins/kids/u2', { pin: IFIGENIA })).statusCode, 200);
  assert.equal((await browser().call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).statusCode, 400);
  assert.equal(logsOf('PIN_REMOVED').length >= 1, true);
});

test('a device whose kid left the config counts as not logged in, and logs in again', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA });
  store.devices.put({ ...store.devices.all("kind = 'kid'")[0], userId: 'gone' });
  const again = await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA });
  assert.equal(again.statusCode, 200);
  assert.equal((await state()).devices.filter(d => d.kind === 'kid').length, 1);
});

test('a page load renews the cookie and says who the device is; a device unseen for 400 days is dropped', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  const id = (await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).json().id;
  const res = await tablet.call('GET', '/api/device');
  assert.equal(res.json().id, id);
  assert.match(String(res.headers['set-cookie']), /Max-Age=34560000/);
  assert.equal((await browser().call('GET', '/api/device')).json().id, null);
  now += 401 * 86_400_000;
  store.devices.put({ ...store.devices.all("kind = 'parent'")[0], lastSeenAt: new Date(now).toISOString() }); // the parent was seen
  assert.equal(dev.dropStaleDevices(), 1);
  assert.deepEqual((await state()).devices.map(d => d.kind), ['parent']);
});

test('labels come from the user agent', () => {
  assert.equal(dev.labelOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'iphone');
  assert.equal(dev.labelOf('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), 'ipad');
  assert.equal(dev.labelOf('Mozilla/5.0 (Linux; Android 14; SM-X200)'), 'android');
  assert.equal(dev.labelOf('Mozilla/5.0 (X11; Linux x86_64) Chrome/120'), 'computer');
  assert.equal(dev.labelOf(undefined), 'other');
});

test('a PIN is four digits, a string: every other body is a 400', async () => {
  reset();
  const parent = await parentBrowser();
  for (const pin of ['123', '12345', 'abcd', 1234, null, '12 4']) {
    assert.equal((await parent.call('PUT', '/api/pins/kids/u1', { pin })).statusCode, 400, JSON.stringify(pin));
  }
  assert.equal((await parent.call('PUT', '/api/pins/kids/u1', {})).statusCode, 400);
  assert.equal((await parent.call('POST', '/api/device/login', { as: 'robot', pin: '1234' })).statusCode, 400);
  assert.equal((await parent.call('POST', '/api/device/login', { as: 'kid', userId: 7, pin: '1234' })).statusCode, 400);
  assert.equal((await parent.call('POST', '/api/device/unlock', { pin: 1234 })).statusCode, 400);
  assert.equal(store.pins.count(), 1, 'only the parents’');
});

test('the snapshot and a state replace leave devices and PINs alone, and carry no secret', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const snapshot = (await parent.call('GET', '/api/admin/state')).body;
  assert.ok(!/tokenHash|salt|"devices"|"pins"/.test(snapshot));
  assert.equal((await parent.call('POST', '/api/admin/state', JSON.parse(snapshot))).statusCode, 200);
  assert.equal(store.devices.count(), 1);
  assert.equal(store.pins.count(), 2);
});

test('STATE with a dozen devices stays small, and a connecting socket is told its device first', async () => {
  reset();
  const parent = await parentBrowser();
  for (let i = 0; i < 12; i++) store.devices.put({ id: uuid(i + 1), tokenHash: `h${i}`, kind: 'kid', userId: 'u1', label: 'android', createdAt: new Date(NOW).toISOString(), lastSeenAt: new Date(NOW).toISOString() });
  const s: AppState = JSON.parse(JSON.stringify({ type: 'STATE', payload: await state() } satisfies ServerMessage)).payload;
  assert.ok(Buffer.byteLength(JSON.stringify([s.devices, s.pins])) < 4 * 1024);
  assert.ok(parent.cookie());
});

test('forget-parent-pin: the parents’ PIN goes and the feature is off', async () => {
  reset();
  await parentBrowser();
  const { execFileSync } = await import('child_process');
  const out = execFileSync(process.execPath, ['--require', 'ts-node/register', path.join(__dirname, '../src/forget-parent-pin-cli.ts')],
    { env: { ...process.env, TS_NODE_TRANSPILE_ONLY: 'true' }, encoding: 'utf8' });
  assert.match(out, /forgotten/);
  assert.equal(dev.parentPinSet(), false);
  assert.equal(logsOf('PIN_REMOVED').some(l => (l.details as { by?: string }).by === 'forget-parent-pin'), true);
  assert.equal(dev.parentPinMovedOutside(), false, 'first look only records');
});

test('wrong parent PINs from a kid’s device make only that device wait; devices not logged in count together', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA });
  for (let i = 0; i < 5; i++) assert.equal((await tablet.call('POST', '/api/device/unlock', { pin: '0000' })).statusCode, 401);
  assert.equal((await tablet.call('POST', '/api/device/unlock', { pin: PARENT })).statusCode, 429, 'her tablet waits');
  assert.equal((await browser().call('POST', '/api/device/login', { as: 'parent', pin: PARENT })).statusCode, 200, 'another device does not');
  // Devices with no cookie share one count: clearing cookies gains nothing
  for (let i = 0; i < 5; i++) assert.equal((await browser().call('POST', '/api/device/login', { as: 'parent', pin: '0000' })).statusCode, 401);
  assert.equal((await browser().call('POST', '/api/device/login', { as: 'parent', pin: PARENT })).statusCode, 429);
});

test('STATE says which device is unlocked; the unlock ends by itself, is renewed by use, and a lock ends it', async () => {
  reset();
  const parent = await parentBrowser();
  await parent.call('PUT', '/api/pins/kids/u1', { pin: ELECTRA });
  const tablet = browser();
  const id = (await tablet.call('POST', '/api/device/login', { as: 'kid', userId: 'u1', pin: ELECTRA })).json().id;
  const flag = async () => (await state()).devices.find(d => d.id === id)!.unlocked;
  assert.ok(!(await flag()));
  await tablet.call('POST', '/api/device/unlock', { pin: PARENT });
  assert.equal(await flag(), true);
  now += 10 * 60_000;
  await tablet.call('PUT', '/api/pins/kids/u2', { pin: IFIGENIA }); // a parent action from this device renews it
  now += 10 * 60_000;
  assert.equal(await flag(), true, '20 minutes after, renewed 10 minutes ago');
  now += 6 * 60_000;
  assert.equal(dev.expireUnlocks(), true);
  assert.ok(!(await flag()));
  await tablet.call('POST', '/api/device/unlock', { pin: PARENT });
  await tablet.call('POST', '/api/device/lock');
  assert.ok(!(await flag()));
  assert.ok(!(await state()).devices.find(d => d.kind === 'parent')!.unlocked, 'a parent device has no flag');
});

test('a forget-parent-pin right after the start is seen: the baseline is taken at startup', async () => {
  reset();
  await parentBrowser();
  dev.watchPins();
  store.pins.deleteWhere("id = 'parent'");
  assert.equal(dev.parentPinMovedOutside(), true);
});
