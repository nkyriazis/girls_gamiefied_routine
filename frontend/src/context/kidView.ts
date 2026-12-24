import type { AppState, Device, ServerEvent, User } from '@shared/types';

// What a device shows (#181, GLOSSARY.md: Her device, Shared screen), decided here and nowhere else: the pages never
// ask who is logged in, they read what useGame() gives them. `users` stays everyone (names, gifts, the group game's
// setup); `kids` is whom this screen shows, and on her device the lists below are narrowed to hers. Pure, no React.

export type View =
  /** STATE or DEVICE hasn't come yet: show nothing, so neither the login nor the other kid's things flash */
  | { mode: 'wait' }
  /** The PINs are on and this device is not logged in (or its kid left the config): the login screen */
  | { mode: 'login' }
  /** Every kid, as before: the PINs are off, a shared screen, or a parent's device */
  | { mode: 'all'; device: Device | null }
  /** Hers only */
  | { mode: 'kid'; userId: string; device: Device };

export interface ViewInput {
  hasState: boolean;
  /** The DEVICE message has come (a server without it never sends it) */
  deviceKnown: boolean;
  deviceId: string | null;
  devices: Device[];
  pins?: AppState['pins']; // absent from a server that doesn't know them: off
  userIds: string[];
}

export function viewOf(input: ViewInput): View {
  if (!input.hasState) return { mode: 'wait' };
  // No parent PIN: as today on every device, and no waiting for a message an older server never sends
  if (!input.pins?.parent) return { mode: 'all', device: null };
  if (!input.deviceKnown) return { mode: 'wait' };
  const device = input.devices.find(d => d.id === input.deviceId);
  if (!device) return { mode: 'login' };
  if (device.kind !== 'kid') return { mode: 'all', device };
  // Hers; a device whose kid left the config counts as not logged in
  return device.userId && input.userIds.includes(device.userId) ? { mode: 'kid', userId: device.userId, device } : { mode: 'login' };
}

/** What narrow() reads and narrows: the lists a kid's own screen shows. */
export type Narrowable = Pick<AppState, 'users' | 'routineRuns' | 'flowRuns' | 'exerciseAssignments' | 'deedInstances' | 'groupGames'
  | 'purchases' | 'gifts' | 'lessonRuns' | 'examSheets' | 'examResults'> & { config: Pick<AppState['config'], 'deeds'> };

/** Whom the screen shows: everyone, or her alone. */
export function kidsOf(users: User[], view: View): User[] {
  return view.mode === 'kid' ? users.filter(u => u.id === view.userId) : users;
}

/**
 * The lists on her device narrowed to hers (every other mode: untouched). Her routine runs, the alarms and flows for
 * her or for everyone (no `userIds`), her exercises, the deeds she may take or has taken, the group games she plays
 * in, her lessons and exams, and the purchases and gifts that are hers. An instance of a deed with no list of eligible
 * kids is for every kid.
 */
export function narrow<S extends Narrowable>(state: S, view: View): S {
  if (view.mode !== 'kid') return state;
  const me = view.userId;
  const eligible = (deedId: string) => {
    const list = state.config.deeds?.find(d => d.id === deedId)?.eligibleUsers;
    return !list || list.length === 0 || list.includes(me);
  };
  return {
    ...state,
    routineRuns: state.routineRuns.filter(r => r.userId === me),
    flowRuns: state.flowRuns.filter(r => !r.userIds || r.userIds.length === 0 || r.userIds.includes(me)),
    exerciseAssignments: state.exerciseAssignments.filter(a => a.userId === me),
    deedInstances: state.deedInstances.filter(i => (i.claimedBy ? i.claimedBy === me : eligible(i.deedId))),
    groupGames: state.groupGames.filter(g => g.playerIds.includes(me)),
    purchases: state.purchases.filter(p => p.userId === me),
    gifts: state.gifts.filter(g => g.fromUserId === me || g.toUserId === me),
    lessonRuns: state.lessonRuns.filter(r => r.userId === me),
    examSheets: state.examSheets.filter(s => s.userId === me),
    examResults: state.examResults.filter(r => r.userId === me),
  };
}

/** Does a one-off event belong on this screen? On her device the toasts and the closed-routine notice are hers only. */
export function eventShown(view: View, event: ServerEvent): boolean {
  if (view.mode !== 'kid') return true;
  const payload = event.payload as { userId?: string } | undefined;
  // An event that names no kid is for every screen; one that names a kid, for hers
  return !payload?.userId || payload.userId === view.userId;
}

/** Whose dismissal an alarm button sends: hers on her own device (it ends for her alone, #181), none on every other screen (for everyone). */
export function dismissAs(view: View): string | undefined {
  return view.mode === 'kid' ? view.userId : undefined;
}
