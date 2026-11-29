// A page renders only a STATE from the build it was loaded with (#147). The build is the commit a release was
// built from: frontend/Dockerfile writes it into index.html (<meta name="build">) and /build.json, the backend
// gets it as BUILD_ID and sends it in every STATE (AppState.build). 'dev' (the dev stack, a local image) never
// reloads. GameProvider asks decide() at every STATE from another build, and every few seconds while it holds one.
// Pure but for the helpers at the end, so npm test runs it (build.test.ts).

export const DEV = 'dev';

export type Verdict = 'apply' | 'hold' | 'reload';

export function decide({ mine, server, served, reloadedFor }: {
    mine: string;               // the build this page was loaded with
    server: string;             // the build the STATE came from
    served: string | undefined; // what nginx serves now (build.json), undefined when it can't be asked
    reloadedFor: string | null; // the build this tab last reloaded for
}): Verdict {
    if (mine === DEV || server === DEV || mine === server) return 'apply';
    // This tab reloaded for that build and still runs another page: a service worker (the https profile,
    // #113) handed back its precached index.html. One reload per build: apply, as before #147
    if (reloadedFor === server) return 'apply';
    // A reload brings the server's build only once nginx serves it (the backend restarts first)
    return served === server ? 'reload' : 'hold';
}

/** The build in build.json's answer; undefined for anything else (an image without it answers index.html) */
export function servedBuild(json: unknown): string | undefined {
    const build = (json as { build?: unknown } | null)?.build;
    return typeof build === 'string' && build ? build : undefined;
}

// ---- The page's side (not in the tests) ----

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

const KEY = 'reloaded-for-build';

/** The build this tab last reloaded for (sessionStorage outlives the reload, per tab) */
export function reloadedFor(): string | null {
    try { return sessionStorage.getItem(KEY); } catch { return null; }
}

/** Reloads the page for that build, once: false (and no reload) when this tab can't remember it did */
export async function reloadFor(build: string): Promise<boolean> {
    try {
        sessionStorage.setItem(KEY, build);
        if (sessionStorage.getItem(KEY) !== build) return false;
    } catch {
        return false;
    }
    // A service worker (https only) is asked for the new one first, so the reload has a chance to bring it
    try {
        const registration = await navigator.serviceWorker?.getRegistration();
        await Promise.race([registration?.update(), new Promise(resolve => setTimeout(resolve, 3000))]);
    } catch { /* the reload goes ahead */ }
    location.reload();
    return true;
}
