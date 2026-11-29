import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { ConfigWarning, DataConfig } from '../../shared/types';
import { tempDir } from './helpers';

// What data.schema.json can't see (#104): two items with the same id, a link to something that isn't there,
// a blank name or title, a colour that isn't one. Each is a warning only: the Advanced editor's pre-check
// lists it, a save that brings it in goes through, a file on disk with it loads, and the parents' page lists
// it (AppState.configWarnings, /api/admin/validation-status) until it is fixed. Unreadable crons (#89,
// cronConfig.test.ts) are the one check that refuses a save.
const dir = tempDir();
const icon = { type: 'emoji' as const, value: 'x' };
const cfg: DataConfig = {
  schemaVersion: 3,
  users: [
    { id: 'u1', name: 'Ηλέκτρα', avatar: icon, color: 'var(--color-accent)' },
    { id: 'u2', name: 'Ιφιγένεια', avatar: icon, color: 'rebeccapurple' },
  ],
  tasks: [{ id: 't1', title: 'Δόντια', icon, stars: 1 }, { id: 't2', title: 'Ντύσιμο', icon, stars: 1 }],
  routines: [{ id: 'r1', title: 'Πρωινό', themeColor: 'var(--color-primary)', icon }],
  routineTasks: [
    { id: 'rt1', routineId: 'r1', taskId: 't1', order: 1, durationSeconds: 60 },
    { id: 'rt2', routineId: 'r1', taskId: 't2', order: 2, durationSeconds: 60 },
  ],
  kidRoutines: [
    { id: 'a1', userId: 'u1', routineId: 'r1' },
    { id: 'a2', userId: 'u2', routineId: 'r1' },
  ],
  flows: [
    {
      id: 'f1', steps: [
        { type: 'alarm', props: {} },
        { type: 'parallel', actions: [
          { type: 'routine', kidRoutineId: 'a1' }, { type: 'routine', kidRoutineId: 'a2' }, { type: 'flow', flowId: 'f2' },
        ] },
      ],
    },
    { id: 'f2', steps: [{ type: 'alarm', props: {} }] },
  ],
  schedules: [
    { id: 's1', cron: '0 7 * * *', type: 'flow', targetId: 'f1' },
    { id: 's2', cron: '0 20 * * *', type: 'routine', targetId: 'a1' },
    { id: 's3', cron: '0 21 * * *', type: 'flow', targetId: 'alarm' },
  ],
  rewards: [{ id: 'park', title: 'Πάρκο', cost: 10, icon }, { id: 'film', title: 'Ταινία', cost: 20, icon }],
  deeds: [{ id: 'dishes', title: 'Πιάτα', icon, defaultStars: 5, availabilityCron: '0 18 * * *', expirationHours: 4, eligibleUsers: ['u1', 'u2'] }],
  settings: { timezone: 'Europe/Athens' },
};

const DATA = path.join(dir, 'data.json');
writeFileSync(DATA, JSON.stringify(cfg));
writeFileSync(path.join(dir, 'exercises.json'), JSON.stringify({ exercises: [] }));
process.env.DATA_FILE = DATA;
process.env.EXERCISES_FILE = path.join(dir, 'exercises.json');
process.env.DB_FILE = path.join(dir, 'routine.db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { configProblems, isColour } = require('../src/configChecks') as typeof import('../src/configChecks');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { reloadConfig, configError, config } = require('../src/config') as typeof import('../src/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const db = require('../src/db') as typeof import('../src/db');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { server } = require('../src/server') as typeof import('../src/server');
if (reloadConfig()?.type !== 'updated') throw new Error('test config rejected: ' + JSON.stringify(configError()));
before(() => server.ready());

const edit = (change: (d: DataConfig) => void): DataConfig => {
  const d = structuredClone(cfg);
  change(d);
  return d;
};
// A flow of one parallel step that starts these flows
const flowOf = (id: string, starts: string[], before: DataConfig['flows'][number]['steps'] = []): DataConfig['flows'][number] =>
  ({ id, steps: [...before, { type: 'parallel', actions: starts.map(flowId => ({ type: 'flow' as const, flowId })) }] });
const actions = (d: DataConfig) => (d.flows[0].steps[1] as { actions: { kidRoutineId?: string; flowId?: string }[] }).actions;
const brief = (w: ConfigWarning) => `${w.kind} ${w.path} ${'value' in w ? w.value : w.cron}`;

test('the clean config, and the example data.json, have none', () => {
  assert.deepEqual(configProblems(cfg), []);
  const dev = JSON.parse(readFileSync(path.join(__dirname, '..', 'data.example.json'), 'utf-8')) as DataConfig;
  assert.deepEqual(configProblems(dev).map(brief), []);
});

const cases: [string, (d: DataConfig) => void, string][] = [
  // the same id twice in one list: the second one is named
  ['two kids with one id', d => { d.users.push({ ...d.users[1], id: 'u1', name: 'Τρίτη' }); }, 'duplicate-id /users/2/id u1'],
  ['two tasks with one id', d => { d.tasks[1].id = 't1'; d.routineTasks[1].taskId = 't1'; }, 'duplicate-id /tasks/1/id t1'],
  ['two routineTasks with one id', d => { d.routineTasks[1].id = 'rt1'; }, 'duplicate-id /routineTasks/1/id rt1'],
  ['two kids\' routines with one id', d => { d.kidRoutines[1].id = 'a1'; actions(d)[1].kidRoutineId = 'a1'; }, 'duplicate-id /kidRoutines/1/id a1'],
  ['two flows with one id', d => { d.flows[1].id = 'f1'; actions(d).pop(); }, 'duplicate-id /flows/1/id f1'],
  ['two schedules with one id', d => { d.schedules[1].id = 's1'; }, 'duplicate-id /schedules/1/id s1'],
  ['two rewards with one id', d => { d.rewards[1].id = 'park'; }, 'duplicate-id /rewards/1/id park'],
  ['two chores with one id', d => { d.deeds!.push({ ...d.deeds![0], title: 'Άλλη' }); }, 'duplicate-id /deeds/1/id dishes'],
  ['a flow with a kid\'s routine\'s id (one namespace)', d => { d.flows[1].id = 'a2'; actions(d)[2].flowId = 'a2'; }, 'duplicate-id /flows/1/id a2'],
  // links to nothing
  ['a kid\'s routine for a missing kid', d => { d.kidRoutines[0].userId = 'u3'; }, 'missing-link /kidRoutines/0/userId u3'],
  ['a kid\'s routine of a missing routine', d => { d.kidRoutines[0].routineId = 'r9'; }, 'missing-link /kidRoutines/0/routineId r9'],
  ['a routine task of a missing task', d => { d.routineTasks[0].taskId = 't-missing'; }, 'missing-link /routineTasks/0/taskId t-missing'],
  ['a routine task of a missing routine', d => { d.routineTasks[0].routineId = 'r9'; }, 'missing-link /routineTasks/0/routineId r9'],
  ['a schedule of nothing', d => { d.schedules[0].targetId = 'no-such-flow'; }, 'missing-link /schedules/0/targetId no-such-flow'],
  ['a flow step\'s routine of a missing kid\'s routine', d => { actions(d)[1].kidRoutineId = 'u2-assign-mornin'; }, 'missing-link /flows/0/steps/1/actions/1/kidRoutineId u2-assign-mornin'],
  ['a flow step\'s flow that is missing', d => { actions(d)[2].flowId = 'f9'; }, 'missing-link /flows/0/steps/1/actions/2/flowId f9'],
  ['a chore for a missing kid', d => { d.deeds![0].eligibleUsers = ['u1', 'u3']; }, 'missing-link /deeds/0/eligibleUsers/1 u3'],
  // a kid's progress (#71) that is no place in her grade's book: the draw follows the pace
  ['a maths chapter the book has not', d => { d.users[0].grade = 3; d.users[0].progress = { maths: '21', language: '2.3' }; }, 'missing-link /users/0/progress/maths 21'],
  ['a holiday lesson, which is no place', d => { d.users[0].grade = 3; d.users[0].progress = { language: '5.1' }; }, 'missing-link /users/0/progress/language 5.1'],
  ['progress for a grade with no books here', d => { d.users[0].grade = 4; d.users[0].progress = { maths: '12' }; }, 'missing-link /users/0/progress/maths 12'],
  // blank
  ['a kid named with spaces', d => { d.users[1].name = '  '; }, 'blank /users/1/name   '],
  ['a task with a blank title', d => { d.tasks[0].title = ' '; }, 'blank /tasks/0/title  '],
  ['a routine with a blank title', d => { d.routines[0].title = '\t'; }, 'blank /routines/0/title \t'],
  ['a reward with a blank title', d => { d.rewards[0].title = ' '; }, 'blank /rewards/0/title  '],
  ['a chore with a blank title', d => { d.deeds![0].title = ' '; }, 'blank /deeds/0/title  '],
  // colours
  ['a kid\'s colour typo', d => { d.users[1].color = 'var(--color-secondry)'; }, 'colour /users/1/color var(--color-secondry)'],
  ['a routine\'s colour typo', d => { d.routines[0].themeColor = 'bleu'; }, 'colour /routines/0/themeColor bleu'],
  // flow cycles (#121): one warning per cycle, at the action that closes it
  ['a flow that starts itself (loop → loop)', d => { d.flows.push(flowOf('loop', ['loop'])); }, 'flow-cycle /flows/2/steps/0/actions/0/flowId loop'],
  ['two flows that start each other (ping → pong → ping)', d => { d.flows.push(flowOf('ping', ['pong']), flowOf('pong', ['ping'])); },
    'flow-cycle /flows/3/steps/0/actions/0/flowId ping'],
  ['a flow that starts itself after its routine (rr: routine, then rr)', d => { d.flows.push(flowOf('rr', ['rr'], [{ type: 'parallel', actions: [{ type: 'routine', kidRoutineId: 'a1' }] }])); },
    'flow-cycle /flows/2/steps/1/actions/0/flowId rr'],
  // the reserved id «alarm» (#121): a schedule or push with it always rings the plain alarm
  ['a kid\'s routine with the id «alarm»', d => { d.kidRoutines.push({ id: 'alarm', userId: 'u1', routineId: 'r1' }); },
    'reserved-id /kidRoutines/2/id alarm'],
  ['a flow with the id «alarm»', d => { d.flows.push({ id: 'alarm', steps: [{ type: 'alarm', props: {} }] }); }, 'reserved-id /flows/2/id alarm'],
];

for (const [name, change, expected] of cases) {
  test(`${name}: one problem, said in Greek`, () => {
    const found = configProblems(edit(change));
    assert.deepEqual(found.map(brief), [expected]);
    assert.match(found[0].message, /[α-ω]/);
  });
}

test('a duplicate kid names both kids and what they share', () => {
  const [w] = configProblems(edit(d => { d.users.push({ ...d.users[0], name: 'Τρίτη' }); }));
  assert.match(w.message, /Ηλέκτρα/);
  assert.match(w.message, /Τρίτη/);
  assert.match(w.message, /αστέρια/);
});

test('a chore whose every kid is missing can be done by nobody, and says so', () => {
  const [w] = configProblems(edit(d => { d.deeds![0].eligibleUsers = ['u3']; }));
  assert.match(w.message, /κανένα παιδί/);
});

// #146: the parents' page lists an achievement as «Επιτυχία», so a warning about one never calls it «δουλειά»
// (GLOSSARY.md: a chore is a job around the house). The nouns are shared/deedKinds.ts's.
test('a warning names a deeds[] item by its kind: an achievement is «η επιτυχία», never «η δουλειά»', () => {
  const achievement = (change: (c: NonNullable<DataConfig['deeds']>[number]) => void) => (d: DataConfig) => {
    d.deeds![0].kind = 'achievement';
    change(d.deeds![0]);
  };
  const one = (change: (d: DataConfig) => void) => configProblems(edit(change)).map(w => w.message);
  for (const message of [
    ...one(achievement(c => { c.eligibleUsers = ['u1', 'u3']; })),
    ...one(achievement(c => { c.eligibleUsers = ['u3']; })),
    ...one(achievement(c => { c.title = ' '; })),
    ...one(achievement(c => { c.availabilityCron = '0 25 * * *'; })),
  ]) {
    assert.match(message, /^Η επιτυχία «/, message);
    assert.doesNotMatch(message, /δουλει/, message);
  }
  assert.match(one(d => { d.deeds![0].eligibleUsers = ['u1', 'u3']; })[0], /^Η δουλειά «Πιάτα» είναι και για το παιδί «u3»/);
  // Two of a kind, or one of each
  const twice = (kind: 'chore' | 'achievement') => one(d => { d.deeds!.push({ ...d.deeds![0], title: 'Άλλη', kind }); })[0];
  assert.match(twice('chore'), /^Δύο δουλειές έχουν το id «dishes»/);
  assert.match(one(d => { d.deeds![0].kind = 'achievement'; d.deeds!.push({ ...d.deeds![0], title: 'Άλλη' }); })[0], /^Δύο επιτυχίες έχουν/);
  assert.match(twice('achievement'), /^Μια δουλειά και μια επιτυχία έχουν το id «dishes»/);
});

test('a flow cycle names its path and says only that the action closing it starts nothing', () => {
  const [self] = configProblems(edit(d => { d.flows.push(flowOf('loop', ['loop'])); }));
  assert.match(self.message, /«loop», βήμα 1, ξεκινά τον εαυτό της \(loop → loop\)/);
  assert.match(self.message, /αυτή η ενέργεια δεν ξεκινά τίποτα/);
  const [pair] = configProblems(edit(d => { d.flows.push(flowOf('ping', ['pong']), flowOf('pong', ['ping'])); }));
  assert.match(pair.message, /\(ping → pong → ping\)/);
  assert.match(pair.message, /η ενέργεια που κλείνει τον κύκλο δεν ξεκινά τίποτα/);
  assert.doesNotMatch(pair.message, /βήμα δεν ξεκινά/); // the step's other actions run
});

// A routine may hold the next step or be skipped (busy, done today): the cycle depends on it, and the message says both
const routineStep = (kidRoutineId = 'a1'): DataConfig['flows'][number]['steps'][number] => ({ type: 'parallel', actions: [{ type: 'routine', kidRoutineId }] });
const SKIPPED = /Αν δεν ξεκινήσει καμία ρουτίνα \(το παιδί είναι ήδη σε ρουτίνα ή την έχει τελειώσει σήμερα\)/;
const OVER = /ξεκινά από την αρχή μόλις κλείσει η ρουτίνα: μια ρουτίνα που έκλεισε με ✕ ή «Κλείσε τη ρουτίνα» ξαναβγαίνει, κάθε φορά/;

test('a flow that starts itself after its routine: starts nothing if the routine is skipped, starts over after it if not', () => {
  const [self] = configProblems(edit(d => { d.flows.push(flowOf('rr', ['rr'], [routineStep()])); }));
  assert.match(self.message, /«rr», βήμα 2, ξεκινά τον εαυτό της \(rr → rr\), μετά από ρουτίνα\./);
  assert.match(self.message, SKIPPED);
  assert.match(self.message, /αυτή η ενέργεια δεν ξεκινά τίποτα\. Αν ξεκινήσει, η ροή ξεκινά από την αρχή/);
  assert.match(self.message, OVER);
  // the routine in a sub-flow started before: the same
  const [sub] = configProblems(edit(d => { d.flows.push({ id: 'top', steps: [...flowOf('top', ['inner']).steps, ...flowOf('top', ['top']).steps] }, { id: 'inner', steps: [routineStep()] }); }));
  assert.equal(sub.path, '/flows/2/steps/1/actions/0/flowId');
  assert.match(sub.message, OVER);
  // a ring with the routine on any of its starts, not only the one that closes it
  const [ring] = configProblems(edit(d => { d.flows.push(flowOf('a', ['b'], [routineStep()]), flowOf('b', ['a'])); }));
  assert.match(ring.message, /\(a → b → a\), μετά από ρουτίνα\./);
  assert.match(ring.message, /η ενέργεια που κλείνει τον κύκλο δεν ξεκινά τίποτα\. Αν ξεκινήσει, ο κύκλος ξεκινά από την αρχή/);
});

test('a routine that cannot hold the flow leaves the plain message: in the same step, or of a missing kid\'s routine', () => {
  // every action of a step starts in turn: the flow action is refused whatever the routine does
  const [same] = configProblems(edit(d => { d.flows.push({ id: 'rr', steps: [{ type: 'parallel', actions: [{ type: 'routine', kidRoutineId: 'a1' }, { type: 'flow', flowId: 'rr' }] }] }); }));
  assert.match(same.message, /\(rr → rr\): αυτή η ενέργεια δεν ξεκινά τίποτα\.$/);
  // an assignment that doesn't exist starts nothing (its own missing-link says so)
  const found = configProblems(edit(d => { d.flows.push(flowOf('rr', ['rr'], [routineStep('a9')])); }));
  assert.deepEqual(found.map(w => w.kind), ['missing-link', 'flow-cycle']);
  assert.doesNotMatch(found[1].message, SKIPPED);
});

test('three flows in a ring are one warning; a second back edge is a second', () => {
  const ring = configProblems(edit(d => { d.flows.push(flowOf('a', ['b']), flowOf('b', ['c']), flowOf('c', ['a'])); }));
  assert.deepEqual(ring.map(brief), ['flow-cycle /flows/4/steps/0/actions/0/flowId a']);
  assert.match(ring[0].message, /\(a → b → c → a\)/);
  const two = configProblems(edit(d => { d.flows.push(flowOf('a', ['b']), flowOf('b', ['a', 'b'])); }));
  assert.deepEqual(two.map(brief), ['flow-cycle /flows/3/steps/0/actions/0/flowId a', 'flow-cycle /flows/3/steps/0/actions/1/flowId b']);
});

test('no flow cycle: a diamond, or a flow that starts itself again after an alarm', () => {
  // two paths to one flow
  assert.deepEqual(configProblems(edit(d => { d.flows.push(flowOf('top', ['l', 'r']), flowOf('l', ['end']), flowOf('r', ['end']), flowOf('end', [])); })), []);
  // A: alarm, then A rings again after each dismissal (the runtime restarts it, #121)
  assert.deepEqual(configProblems(edit(d => { d.flows.push(flowOf('again', ['again'], [{ type: 'alarm', props: {} }])); })), []);
  // A starts B, which waits at an alarm, and only then starts A: a restart, not a cycle
  assert.deepEqual(configProblems(edit(d => {
    d.flows.push(flowOf('a', ['b']), flowOf('b', ['a'], [{ type: 'parallel', actions: [{ type: 'flow', flowId: 'f2' }] }]));
  })), []);
});

test('a kid\'s routine and a flow both «alarm»: two reserved ids, no duplicate', () => {
  const found = configProblems(edit(d => {
    d.kidRoutines.push({ id: 'alarm', userId: 'u1', routineId: 'r1' });
    d.flows.push({ id: 'alarm', steps: [{ type: 'alarm', props: {} }] });
  }));
  assert.deepEqual(found.map(brief), ['reserved-id /kidRoutines/2/id alarm', 'reserved-id /flows/2/id alarm']);
  assert.match(found[0].message, /απλό ξυπνητήρι/);
});

test('colours: theme tokens, hex, CSS functions and named colours pass; typos do not', () => {
  for (const c of ['var(--color-accent)', 'var( --color-text-muted )', '#fff', '#FF0050', '#ff005080', '#abcd', 'rgb(1 2 3)',
    'rgba(0, 0, 0, .5)', 'hsl(10 50% 50%)', 'oklch(70% 0.1 200)', 'color-mix(in srgb, red, blue)', 'red', 'RebeccaPurple',
    'transparent', 'currentColor', 'var(--color-nope, #fff)']) {
    assert.equal(isColour(c), true, c);
  }
  for (const c of ['var(--color-secondry)', 'var(--glass-bg)', 'var(--color-nope)', '#ff000', '#ggg', 'rde', '', ' ', 'red;',
    'rgb(', 'rgb(1 2 3', 'url(x)', 'var(--color-accent']) {
    assert.equal(isColour(c), false, c);
  }
});

async function post(url: string, body: unknown) {
  const res = await server.inject({ method: 'POST', url, payload: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  return { status: res.statusCode, body: res.json() as Record<string, unknown> };
}
const live = (): DataConfig => JSON.parse(readFileSync(DATA, 'utf-8'));
// The scene of the PR's evidence, smaller: one of each
const bad = edit(d => {
  d.users[1].color = 'var(--color-secondry)';
  d.users.push({ id: 'u1', name: 'Τρίτη', avatar: icon, color: 'red' });
  d.users.push({ id: 'u4', name: '  ', avatar: icon, color: 'red' });
  d.schedules[0].targetId = 'no-such-flow';
});
const BAD = ['duplicate-id /users/2/id u1', 'missing-link /schedules/0/targetId no-such-flow', 'blank /users/3/name   ',
  'colour /users/1/color var(--color-secondry)'];
const warnings = async () => (await db.appState()).configWarnings.map(brief);

test("the Advanced editor's pre-check lists them as warnings, and the file is valid", async () => {
  const res = await post('/api/admin/validate', bad);
  assert.equal(res.body.valid, true);
  assert.equal(res.body.errors, undefined);
  assert.deepEqual((res.body.warnings as ConfigWarning[]).map(brief), BAD);
  assert.deepEqual((await post('/api/admin/validate', cfg)).body, { valid: true, warnings: [] });
});

test('a save that brings them in goes through, and the parents are told', async () => {
  const res = await post('/api/admin/data?source=advanced', bad);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(live(), bad);
  assert.deepEqual(await warnings(), BAD);
  const status = (await server.inject({ method: 'GET', url: '/api/admin/validation-status' })).json();
  assert.equal(status.config, null);
  assert.deepEqual(status.warnings.map(brief), BAD);
});

test('fixing them saves and clears them', async () => {
  assert.equal((await post('/api/admin/data?source=advanced', cfg)).status, 200);
  assert.deepEqual(await warnings(), []);
});

test('a data.json on disk with them loads (no error) and lists every one', async () => {
  writeFileSync(DATA, JSON.stringify(bad, null, 2));
  assert.equal(reloadConfig()?.type, 'updated');
  assert.equal(configError(), null);
  assert.equal(config().users.length, 4);
  assert.deepEqual(await warnings(), BAD);
});

// #146 (store): a reward is «ανταμοιβή» on the parents' page (Ρυθμίσεις → Ανταμοιβές), and «δώρο» is a gift of
// stars (GLOSSARY.md: Reward, Gift), so a warning about a reward never calls it a gift.
test('a warning names a reward «η ανταμοιβή», never «το δώρο»', () => {
  const one = (change: (d: DataConfig) => void) => configProblems(edit(change)).map(w => w.message);
  const [twice] = one(d => { d.rewards[1].id = 'park'; });
  assert.match(twice, /^Δύο ανταμοιβές έχουν το id «park»/);
  const [blank] = one(d => { d.rewards[0].title = ' '; });
  assert.match(blank, /^Η ανταμοιβή «park» δεν έχει τίτλο/);
  for (const message of [twice, blank]) assert.doesNotMatch(message, /δώρ/, message);
});

// #146 slice 3: the parents' warnings name a kid's routine «ρουτίνα παιδιού» (GLOSSARY.md: Kid's routine, _Avoid_
// «ανάθεση»), the plain alarm «ξυπνητήρι» (Alarm, _Avoid_ «Ειδοποίηση») and the parent's close by its button
// (Close, _Avoid_ «Τέλος»)
test('the warnings say a kid\'s routine, the alarm and the close in the glossary\'s words', () => {
  const messages = configProblems(edit(d => {
    d.kidRoutines.push({ id: 'u3-a', userId: 'u3', routineId: 'r1' });
    d.flows.push({ id: 'a2', steps: [{ type: 'alarm', props: {} }] }, { id: 'alarm', steps: [{ type: 'alarm', props: {} }] });
    d.schedules.push({ id: 's9', cron: '0 9 * * *', type: 'routine', targetId: 'nothing' });
    actions(d)[1].kidRoutineId = 'gone';
    d.flows.push(flowOf('rr', ['rr'], [routineStep()]));
  })).map(w => w.message);
  const has = (re: RegExp) => assert.ok(messages.some(m => re.test(m)), `${re}\n${messages.join('\n')}`);
  has(/^Η ρουτίνα παιδιού «u3-a» είναι για το παιδί «u3», που δεν υπάρχει: δεν τη βλέπει κανένα παιδί\.$/);
  has(/^Η ροή «a2» έχει το id μιας ρουτίνας παιδιού: ένα πρόγραμμα ή το «Ξεκίνα τώρα» ξεκινά πάντα τη ρουτίνα του παιδιού, η ροή δεν ξεκινά ποτέ\.$/);
  has(/^Το πρόγραμμα «s9» \(0 9 \* \* \*\) ξεκινά το «nothing», που δεν είναι ούτε ρουτίνα παιδιού ούτε ροή/);
  has(/^Η ροή «f1», βήμα 2, ξεκινά τη ρουτίνα παιδιού «gone», που δεν υπάρχει: αυτή η ρουτίνα δεν ξεκινά\.$/);
  has(/^Η ροή «alarm» έχει το id του απλού ξυπνητηριού: ένα πρόγραμμα ή ένα push με «alarm» χτυπά το απλό ξυπνητήρι, δεν ξεκινά αυτή τη ροή\. Χρειάζεται άλλο id\.$/);
  has(/μια ρουτίνα που έκλεισε με ✕ ή «Κλείσε τη ρουτίνα» ξαναβγαίνει, κάθε φορά\.$/);
  for (const m of messages) assert.doesNotMatch(m, /ανάθεσ|ειδοποίησ|«Τέλος»/i, m);
});
