// A page renders only a STATE from the build it was loaded with (#147). The build is the commit a release was
// built from: frontend/Dockerfile writes it into index.html (<meta name="build">) and /build.json, the backend
// gets it as BUILD_ID and sends it in every STATE (AppState.build). 'dev' (the dev stack, a local image) never
// reloads. GameProvider asks decide() at every STATE from another build, and every few seconds while it holds one;
// ReloadOnCrash asks crashReloads().
// Pure but for the helpers at the end, so npm test runs it (build.test.ts).

export const DEV = 'dev';

export type Verdict = 'apply' | 'hold' | 'reload';

// How long a page holds a STATE from another build while nginx serves something else. A deploy moves nginx
// seconds after the backend; past this only one image moved (a rollback of one image, a half-pulled release),
// and a page that kept holding would freeze on its last screen for good: no routine, alarm or toast would come.
// So it then applies the STATE, as before #147 (one that doesn't fit crashes: ReloadOnCrash, below).
export const HOLD_MAX_MS = 2 * 60_000;

export function decide({ mine, server, served, reloadedFor, heldFor }: {
    mine: string;               // the build this page was loaded with
    server: string;             // the build the STATE came from
    served: string | undefined; // what nginx serves now (build.json), undefined when it can't be asked
    reloadedFor: string | null; // the build this tab last reloaded for, to follow a release
    heldFor: number;            // ms since this page began holding STATEs from that build
}): Verdict {
    if (mine === DEV || server === DEV || mine === server) return 'apply';
    // This tab reloaded for that build and still runs another page: a service worker (the https profile,
    // #113) handed back its precached index.html. One reload per build: apply, as before #147
    if (reloadedFor === server) return 'apply';
    // A reload brings the server's build only once nginx serves it (the backend restarts first)
    if (served === server) return 'reload';
    return heldFor >= HOLD_MAX_MS ? 'apply' : 'hold';
}

/** A screen that crashed reloads the page, once per build: its own memory, apart from a release's reload,
 *  so a page that reloaded itself into a build can still recover from a crash on it */
export function crashReloads({ mine, build, crashedFor }: {
    mine: string;               // the build this page was loaded with
    build: string;              // the build of the STATE it renders (its own before the first STATE)
    crashedFor: string | null;  // the build this tab last reloaded for after a crash
}): boolean {
    return mine !== DEV && build !== DEV && crashedFor !== build;
}

/** The build in build.json's answer; undefined for anything else (an image without it answers index.html) */
export function servedBuild(json: unknown): string | undefined {
    const build = (json as { build?: unknown } | null)?.build;
    return typeof build === 'string' && build ? build : undefined;
}

// ---- The page's side (the tests reach only the memory, with their own) ----

/** The build this page was loaded with (index.html's <meta name="build">) */
export function pageBuild(): string {
    return document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content || DEV;
}

/** What nginx serves now; undefined when it can't be asked (restarting) */
export async function fetchServed(): Promise<string | undefined> {
    try {
        const res = await fetch('/build.json', { cache: 'no-store' });
        return res.ok ? servedBuild(await res.json()) : undefined;
    } catch {
        return undefined;
    }
}

// Why a tab reloaded, each remembered apart: the release's reload must not use up the crash's, nor the other way
export type Reason = 'release' | 'crash';
const KEYS: Record<Reason, string> = { release: 'reloaded-for-build', crash: 'crash-reloaded-for-build' };
export type Memory = Pick<Storage, 'getItem' | 'setItem'>;
const tabMemory = (): Memory | null => {
    try { return sessionStorage; } catch { return null; }
};

/** The build this tab last reloaded for, for that reason (sessionStorage outlives the reload, per tab) */
export function reloadedFor(reason: Reason, memory: Memory | null = tabMemory()): string | null {
    try { return memory?.getItem(KEYS[reason]) ?? null; } catch { return null; }
}

/** Remembers a reload for that build and reason: false when this tab can't */
export function remember(reason: Reason, build: string, memory: Memory | null = tabMemory()): boolean {
    try {
        memory?.setItem(KEYS[reason], build);
        return reloadedFor(reason, memory) === build;
    } catch {
        return false;
    }
}

/** Reloads the page for that build, once per reason: false (and no reload) when this tab can't remember it did */
export async function reloadFor(build: string, reason: Reason): Promise<boolean> {
    if (!remember(reason, build)) return false;
    // A service worker (https only) is asked for the new one first, so the reload has a chance to bring it
    try {
        const registration = await navigator.serviceWorker?.getRegistration();
        await Promise.race([registration?.update(), new Promise(resolve => setTimeout(resolve, 3000))]);
    } catch { /* the reload goes ahead */ }
    location.reload();
    return true;
}
