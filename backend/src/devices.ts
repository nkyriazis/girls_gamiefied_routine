import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'crypto';
import { DEVICE_DROP_DAYS, type Device, type DeviceKind, type PinsView } from '../../shared/types';
import { config } from './config';
import { logAction, store } from './db';
import type { DeviceRow } from './store';

// ============================================================================
// Devices and PINs (#181, GLOSSARY.md: Device, Her device, Shared screen, PIN).
//
// A device is a browser the server knows by a cookie (HttpOnly, SameSite=Strict, no Secure: the Pi is plain http)
// holding a random token; the database keeps only the token's sha256. Each kid has a four-digit PIN, and the
// parents have one. With no parent PIN the whole thing is off: every device is as before, /parent included.
// This keeps the kids apart on their own tablets; it is not a security wall (the LAN is trusted, the other routes
// stay open for scripts and tools/), and nothing here reaches into them.
// Nothing secret leaves this file: STATE and the log carry device ids and who has a PIN, never a token or a hash.
// ============================================================================

export const COOKIE_NAME = 'routine_device';
export const COOKIE_MAX_AGE_S = DEVICE_DROP_DAYS * 86_400; // 400 days, renewed at each page load
export const PIN_TRIES = 5; // wrong PINs in a row for one kid (or the parents)...
export const PIN_WAIT_MS = 30_000; // ...and that one waits this long
export const UNLOCK_MS = 15 * 60_000; // /parent open on a kid's or shared device
const SEEN_EVERY_MS = 60_000; // lastSeenAt moves at most this often

// A refusal: its status and a Greek reason the screens show
export class DeviceError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 429, message: string) { super(message); }
}

// Tests move the clock
export const clock = { now: () => Date.now() };

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

// ---- the cookie ------------------------------------------------------------

export function tokenFrom(cookieHeader: string | undefined): string | undefined {
  for (const part of (cookieHeader ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === COOKIE_NAME) return part.slice(at + 1).trim() || undefined;
  }
  return undefined;
}

export const cookieFor = (token: string) =>
  `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${COOKIE_MAX_AGE_S}`;

export function deviceFrom(cookieHeader: string | undefined): DeviceRow | undefined {
  const token = tokenFrom(cookieHeader);
  return token ? store.devices.all('tokenHash = ?', sha256(token))[0] : undefined;
}

/** What the cookie's device is, from the user agent. */
export function labelOf(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/iPad/.test(ua)) return 'ipad';
  if (/Android/.test(ua)) return 'android';
  if (/Windows|Macintosh|Linux|X11|CrOS/.test(ua)) return 'computer';
  return 'other';
}

/** The page loaded (or its socket connected): the device was seen now, at most once a minute. */
export function touch(device: DeviceRow | undefined): void {
  if (!device) return;
  const now = clock.now();
  if (now - Date.parse(device.lastSeenAt) < SEEN_EVERY_MS) return;
  store.devices.put({ ...device, lastSeenAt: new Date(now).toISOString() });
}

/** A device unseen for DEVICE_DROP_DAYS is dropped. */
export function dropStaleDevices(): number {
  return store.devices.deleteWhere('lastSeenAt < ?', new Date(clock.now() - DEVICE_DROP_DAYS * 86_400_000).toISOString());
}

// ---- what STATE carries ----------------------------------------------------

export function devicesView(): Device[] {
  return store.devices.all('1').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(({ tokenHash: _hash, ...device }) => (isUnlocked(device.id) ? { ...device, unlocked: true } : device));
}

export function pinsView(): PinsView {
  const ids = store.pins.all().map(p => p.id);
  return { parent: ids.includes('parent'), kids: ids.filter(i => i.startsWith('kid:')).map(i => i.slice(4)).sort() };
}

export const parentPinSet = () => store.pins.get('parent') !== undefined;

// ---- PINs ------------------------------------------------------------------

function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, Buffer.from(salt, 'hex'), 32).toString('hex');
}

const pinId = (who: string) => (who === 'parent' ? 'parent' : `kid:${who}`);

function checkKid(who: string): void {
  if (who !== 'parent' && !config().users.some(u => u.id === who)) throw new DeviceError(404, 'Δεν βρέθηκε το παιδί');
}

export function setPin(who: string, pin: string): void {
  checkKid(who);
  const salt = randomBytes(16).toString('hex');
  store.pins.put({ id: pinId(who), salt, hash: hashPin(pin, salt) });
  clearTries(pinId(who));
  logAction('PIN_SET', { who });
}

export function removePin(who: string): void {
  if (store.pins.deleteWhere('id = ?', pinId(who)) > 0) logAction('PIN_REMOVED', { who });
  clearTries(pinId(who));
}

// Wrong PINs in a row, per PIN (a kid's, or the parents') and per logged-in device, in memory (a restart forgives).
// Every device not logged in counts as one ('anon'), so clearing cookies gains nothing, and a kid's tablet
// guessing the parents' PIN makes only itself wait.
const clearTries = (pinKey: string) => { for (const k of tries.keys()) if (k.startsWith(`${pinKey}|`)) tries.delete(k); };
const tries = new Map<string, { wrong: number; until: number }>();

/** Throws unless `pin` is `who`'s: 401 wrong, 429 while that PIN waits after PIN_TRIES wrong ones in a row. */
export function checkPin(who: string, pin: string, deviceKey = 'anon'): void {
  const pinKey = pinId(who);
  const id = pinKey;
  const row = store.pins.get(id);
  if (!row) throw new DeviceError(400, who === 'parent' ? 'Δεν υπάρχει PIN γονιού.' : 'Αυτό το παιδί δεν έχει PIN.');
  const key = `${pinKey}|${deviceKey}`;
  const state = tries.get(key) ?? { wrong: 0, until: 0 };
  if (state.until > clock.now()) throw new DeviceError(429, 'Πολλά λάθη. Περίμενε λίγο και δοκίμασε ξανά.');
  const given = Buffer.from(hashPin(pin, row.salt), 'hex');
  if (timingSafeEqual(given, Buffer.from(row.hash, 'hex'))) {
    tries.delete(key);
    return;
  }
  state.wrong += 1;
  if (state.wrong >= PIN_TRIES) { state.until = clock.now() + PIN_WAIT_MS; state.wrong = 0; }
  tries.set(key, state);
  logAction('PIN_WRONG', { who, waiting: state.until > clock.now() });
  throw new DeviceError(401, 'Λάθος PIN. Δοκίμασε ξανά.');
}

// ---- who may do what -------------------------------------------------------

// Devices a parent opened /parent on for a while: deviceId -> until
const unlocked = new Map<string, number>();

export function unlock(device: DeviceRow, pin: string): void {
  checkPin('parent', pin, device.id);
  unlocked.set(device.id, clock.now() + UNLOCK_MS);
  changed();
}
export const lock = (deviceId: string) => { if (unlocked.delete(deviceId)) changed(); };

/** Who hears that a device's unlock began or ended (STATE carries it): set by the server. */
let changed = () => {};
export const onUnlockChange = (fn: () => void) => { changed = fn; };

/** A parent acting from an unlocked device keeps it unlocked: 15 minutes from the last thing she did. */
export function renewUnlock(cookieHeader: string | undefined): void {
  if (unlocked.size === 0) return;
  const device = deviceFrom(cookieHeader);
  if (device && isUnlocked(device.id)) unlocked.set(device.id, clock.now() + UNLOCK_MS);
}

/** Ends the unlocks whose time is up; true when one ended (the tick then sends a STATE). */
export function expireUnlocks(): boolean {
  let ended = false;
  for (const [id, until] of unlocked) if (until <= clock.now()) { unlocked.delete(id); ended = true; }
  return ended;
}
export function isUnlocked(deviceId: string): boolean {
  const until = unlocked.get(deviceId);
  if (until === undefined) return false;
  if (until <= clock.now()) { unlocked.delete(deviceId); return false; }
  return true;
}

/** May this request do what only a parent does? Always while no parent PIN exists (the feature is off). */
export function mayParent(cookieHeader: string | undefined): boolean {
  if (!parentPinSet()) return true;
  const device = deviceFrom(cookieHeader);
  return !!device && (device.kind === 'parent' || isUnlocked(device.id));
}

// ---- log in and out --------------------------------------------------------

export type LoginAs = { as: DeviceKind; userId?: string; pin: string };

/** A device not logged in becomes a kid's, a shared screen or a parent's. Returns it with its new token. */
export function login(current: DeviceRow | undefined, body: LoginAs, userAgent: string | undefined): { device: DeviceRow; token: string } {
  if (!parentPinSet()) throw new DeviceError(400, 'Οι κωδικοί PIN δεν έχουν ενεργοποιηθεί.');
  // A device whose kid left the config counts as not logged in
  const live = current && !(current.kind === 'kid' && !config().users.some(u => u.id === current.userId)) ? current : undefined;
  if (live) throw new DeviceError(409, 'Αυτή η συσκευή έχει ήδη μπει. Μόνο ένας γονιός μπορεί να τη βγάλει.');
  if (body.as === 'kid') {
    if (!body.userId) throw new DeviceError(400, 'Ποιο παιδί;');
    checkKid(body.userId);
    checkPin(body.userId, body.pin, current?.id);
  } else {
    checkPin('parent', body.pin, current?.id);
  }
  if (current) store.devices.deleteWhere('id = ?', current.id);
  return enrol(body.as, body.as === 'kid' ? body.userId : undefined, userAgent);
}

function enrol(kind: DeviceKind, userId: string | undefined, userAgent: string | undefined): { device: DeviceRow; token: string } {
  const token = randomBytes(32).toString('base64url');
  const now = new Date(clock.now()).toISOString();
  const device: DeviceRow = { id: randomUUID(), tokenHash: sha256(token), kind, userId, label: labelOf(userAgent), createdAt: now, lastSeenAt: now };
  store.devices.put(device);
  logAction('DEVICE_LOGIN', { deviceId: device.id, kind, userId, label: device.label });
  return { device, token };
}

/** The first parent PIN: whoever is on /parent sets it, and that device is a parent's from now on (or, if it was hers, open). */
export function firstParentPin(current: DeviceRow | undefined, pin: string, userAgent: string | undefined): { device: DeviceRow; token?: string } {
  setPin('parent', pin);
  if (!current) return enrol('parent', undefined, userAgent);
  if (current.kind !== 'parent') { unlocked.set(current.id, clock.now() + UNLOCK_MS); changed(); }
  return { device: current };
}

/** A parent logs a device out. */
export function logout(id: string, byDeviceId: string | undefined): void {
  const device = store.devices.get(id);
  if (!device) throw new DeviceError(404, 'Δεν βρέθηκε η συσκευή.');
  store.devices.deleteWhere('id = ?', id);
  unlocked.delete(id);
  logAction('DEVICE_LOGOUT', { deviceId: id, kind: device.kind, userId: device.userId, by: byDeviceId });
}

/** Takes the baseline at startup, so a forget-parent-pin run just after it is seen too. */
export const watchPins = () => { seenParentPin = parentPinSet(); };

/** The parent PINs' presence as the last tick saw it: a PIN forgotten from the command line (forget-parent-pin) moves it. */
let seenParentPin: boolean | undefined;
export function parentPinMovedOutside(): boolean {
  const now = parentPinSet();
  const moved = seenParentPin !== undefined && seenParentPin !== now;
  seenParentPin = now;
  return moved;
}
