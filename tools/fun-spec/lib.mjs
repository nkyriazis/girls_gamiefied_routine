// Shared helpers: running the Quint simulator for traces (ITF) and decoding them.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const SEED = process.env.QUINT_SEED ?? '0x5eed';
const here = new URL('.', import.meta.url).pathname;
export const specFile = (kind) => join(here, 'spec', `${kind}.qnt`);

/** Simulator traces of a spec as ITF JSON; a violated invariant makes quint exit non-zero, which throws here. */
export function generateTraces(kind, { traces, steps, invariant = 'inv' }) {
  const dir = mkdtempSync(join(tmpdir(), 'quint-'));
  try {
    execFileSync('quint', ['run', specFile(kind), '--backend', 'typescript', '--invariant', invariant,
      '--max-samples', String(traces), '--n-traces', String(traces), '--max-steps', String(steps), '--seed', SEED,
      '--out-itf', join(dir, 'trace_{seq}.itf.json')], { stdio: 'pipe', env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=3072' } });
    return readdirSync(dir).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  } catch (e) {
    throw new Error(`quint run failed on ${kind}: ${e.stdout ?? ''}${e.stderr ?? ''}`.slice(0, 3000));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const int = (v) => Number(v['#bigint']);
export const set = (v) => v['#set'];
export const map = (v) => v['#map'];
export const ints = (v) => v.map(int);
/** A kid's position in a spec is her id in the rules: 0 is 'k0'; -1 is nobody */
export const kid = (i) => (i < 0 ? null : `k${i}`);
export const kidIds = (n) => Array.from({ length: n }, (_, i) => kid(i));

/** The rules' module: the repo's shared/fun/<kind>.ts, or (RULES_DIR) a copy of it taken from a branch by run.sh */
export const rulesModule = (kind) => import(process.env.RULES_DIR ? `${process.env.RULES_DIR}/${kind}.ts` : `../../shared/fun/${kind}.ts`);

/** The rules' module with a constant changed (the spec's small sizes): a copy of the file under OUT, never the repo's */
export async function patchedRules(kind, from, to) {
  const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs');
  const src = process.env.RULES_DIR ? `${process.env.RULES_DIR}/${kind}.ts` : new URL(`../../shared/fun/${kind}.ts`, import.meta.url).pathname;
  const text = readFileSync(src, 'utf8');
  if (!text.includes(from)) throw new Error(`${kind}.ts no longer has «${from}»: update the replay`);
  const dir = `${process.env.OUT ?? '/tmp/fun-spec-out'}/patched`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${kind}.ts`, text.replace(from, to));
  return import(`${dir}/${kind}.ts`);
}
