// npm test (frontend): when a page reloads itself for the server's build (#147). A page renders only a STATE
// from its own build; one from another build is held (its last screen stays) until nginx serves that build,
// then the page reloads into it, once per build per tab. 'dev' (the dev stack, a local image) never reloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crashReloads, decide, HOLD_MAX_MS, reloadedFor, remember, servedBuild, type Memory } from './build.ts';

const at = (mine: string, server: string, served?: string, reloadedFor: string | null = null, heldFor = 0) =>
    decide({ mine, server, served, reloadedFor, heldFor });

// A tab's sessionStorage
const tab = (): Memory => {
    const items = new Map<string, string>();
    return { getItem: key => items.get(key) ?? null, setItem: (key, value) => { items.set(key, value); } };
};

test('the same build applies', () => {
    assert.equal(at('a1', 'a1'), 'apply');
    assert.equal(at('a1', 'a1', 'b2'), 'apply');
});

test("'dev' on either side never reloads", () => {
    assert.equal(at('dev', 'a1', 'a1'), 'apply');
    assert.equal(at('a1', 'dev', 'dev'), 'apply');
    assert.equal(at('dev', 'dev'), 'apply');
});

test('another build reloads once nginx serves it', () => {
    assert.equal(at('a1', 'b2', 'b2'), 'reload');
});

test('another build is held while nginx serves something else, or cannot be asked', () => {
    assert.equal(at('a1', 'b2', 'a1'), 'hold'); // the backend restarted, nginx not yet
    assert.equal(at('a1', 'b2', undefined), 'hold'); // nginx restarting
    assert.equal(at('b2', 'a1', 'b2'), 'hold'); // a new page on an old backend: reloading brings nothing
});

test('a tab reloads at most once per build: after that it applies as before #147', () => {
    // A service worker (the https profile, #113) can hand back its precached index.html, so the reload
    // brought the same page: no second reload, no loop
    assert.equal(at('a1', 'b2', 'b2', 'b2'), 'apply');
    // An earlier reload, for another build, doesn't count
    assert.equal(at('a1', 'c3', 'c3', 'b2'), 'reload');
});

test('the hold ends: after HOLD_MAX_MS of nginx serving another build the page applies, as before #147', () => {
    // Only one image moved (a rollback of one, a half-pulled release): holding for good would freeze the page
    assert.equal(at('a1', 'b2', 'a1', null, HOLD_MAX_MS - 1), 'hold');
    assert.equal(at('a1', 'b2', 'a1', null, HOLD_MAX_MS), 'apply');
    assert.equal(at('a1', 'b2', undefined, null, HOLD_MAX_MS), 'apply');
    // nginx catching up later still reloads
    assert.equal(at('a1', 'b2', 'b2', null, 10 * HOLD_MAX_MS), 'reload');
    // A deploy moves nginx within seconds: the bound is far above that
    assert.ok(HOLD_MAX_MS >= 60_000);
});

test('a crash reloads once per build, whatever reloaded the tab before', () => {
    const memory = tab();
    const crash = (mine: string, build: string) => crashReloads({ mine, build, crashedFor: reloadedFor('crash', memory) });
    // The kiosk reloaded itself into b2 (a release)...
    assert.ok(remember('release', 'b2', memory));
    assert.equal(reloadedFor('release', memory), 'b2');
    // ...then a screen throws on b2: it still reloads, once
    assert.equal(crash('b2', 'b2'), true);
    assert.ok(remember('crash', 'b2', memory));
    assert.equal(crash('b2', 'b2'), false);
    // The crash's reload doesn't use up the next release's
    assert.equal(reloadedFor('release', memory), 'b2');
    assert.equal(at('b2', 'c3', 'c3', reloadedFor('release', memory)), 'reload');
    // A crash on the next build reloads again
    assert.equal(crash('c3', 'c3'), true);
    // An old page given a new build's STATE: keyed by the STATE's build
    assert.equal(crash('b2', 'c3'), true);
});

test("a crash never reloads 'dev', nor a tab that can't remember", () => {
    assert.equal(crashReloads({ mine: 'dev', build: 'a1', crashedFor: null }), false);
    assert.equal(crashReloads({ mine: 'a1', build: 'dev', crashedFor: null }), false);
    assert.equal(remember('crash', 'a1', null), false); // no sessionStorage: reloadFor doesn't reload
    const full: Memory = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    assert.equal(remember('crash', 'a1', full), false);
});

test("what nginx serves is build.json's build", () => {
    assert.equal(servedBuild({ build: 'b2' }), 'b2');
    assert.equal(servedBuild({ build: '' }), undefined);
    assert.equal(servedBuild({}), undefined);
    assert.equal(servedBuild(null), undefined);
    assert.equal(servedBuild('<!doctype html>'), undefined); // an image without build.json: nginx sends index.html
});
