// npm test (frontend): when a page reloads itself for the server's build (#147). A page renders only a STATE
// from its own build; one from another build is held (its last screen stays) until nginx serves that build,
// then the page reloads into it, once per build per tab. 'dev' (the dev stack, a local image) never reloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, servedBuild } from './build.ts';

const at = (mine: string, server: string, served?: string, reloadedFor: string | null = null) =>
    decide({ mine, server, served, reloadedFor });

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

test("what nginx serves is build.json's build", () => {
    assert.equal(servedBuild({ build: 'b2' }), 'b2');
    assert.equal(servedBuild({ build: '' }), undefined);
    assert.equal(servedBuild({}), undefined);
    assert.equal(servedBuild(null), undefined);
    assert.equal(servedBuild('<!doctype html>'), undefined); // an image without build.json: nginx sends index.html
});
