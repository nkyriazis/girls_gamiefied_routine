// The simulator on a spec (a fixed seed, so a check is reproducible): `inv` must hold, every witness must be violated
// (a witness that holds means the spec can't reach that state, so it proves nothing); then the traces are replayed.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { SEED, specFile } from './lib.mjs';

const kinds = JSON.parse(readFileSync(new URL('./kinds.json', import.meta.url), 'utf8'));
const kind = process.argv[2];
const k = kinds[kind];
if (!k) { console.error(`No spec named ${kind}`); process.exit(1); }
const quint = (inv, samples) => spawnSync('quint', ['run', '--backend', 'typescript', '--seed', SEED, '--max-steps', String(k.steps), specFile(kind), '--invariant', inv, '--max-samples', String(samples)], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=3072' } });
let failed = false;
const inv = quint('inv', k.samples);
if (inv.status === 0) console.log(`ok    ${kind}: inv holds over ${k.samples} runs of ${k.steps} steps`);
else { failed = true; console.error(`FAIL  ${kind}: inv violated\n${inv.stdout}${inv.stderr}`); }
for (const x of k.extraInv ?? []) {
  const r = quint(x, (k.extraSamples ?? 100));
  if (r.status === 0) console.log(`ok    ${kind}: ${x} holds over ${(k.extraSamples ?? 100)} runs`);
  else { failed = true; console.error(`FAIL  ${kind}: ${x} violated\n${r.stdout}${r.stderr}`); }
}
for (const w of k.witnesses) {
  const r = quint(w, k.samples);
  if (r.status !== 0 && /violated/i.test(r.stdout + r.stderr)) console.log(`ok    ${kind}: ${w} is reachable`);
  else { failed = true; console.error(`FAIL  ${kind}: witness ${w} never violated (state unreachable?)\n${r.stdout.slice(-300)}${r.stderr.slice(-300)}`); }
}
const rp = spawnSync('node', ['replay/run.mjs', kind, '150', String(k.steps)], { stdio: 'inherit', cwd: new URL('.', import.meta.url).pathname });
if (rp.status !== 0) failed = true;
process.exit(failed ? 1 : 0);
