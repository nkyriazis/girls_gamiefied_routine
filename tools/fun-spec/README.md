# fun-spec: proofs of the fun games' rules

For each fun game (`shared/fun/<kind>.ts`, GLOSSARY.md: Fun game) a [Quint](https://quint-lang.org) spec of its rules and of the
wrapper around them (`backend/src/funGames.ts`: start, a move by any kid, over, again) on small boards, in `spec/<kind>.qnt`.
Everything runs in Docker (`Dockerfile`: Quint, Apalache, Node 24), 10 GB of memory a container.

```bash
tools/fun-spec/run.sh check  [kind...]   # simulator (fixed seed) + traces replayed on the real rules; minutes
tools/fun-spec/run.sh verify [kind...]   # Apalache, bounded; 30 min a run, one run at a time (flock); can take hours
RULES_FROM=fun- tools/fun-spec/run.sh check pairs   # take shared/fun/<kind>.ts from branch fun-<kind>
```

- **check** (`check.mjs`): `inv` (all the invariants) over random runs, then every witness (`never…`) must be *violated*: a
  witness that holds means the spec can't reach that state, so it proves nothing. Then `replay/run.mjs` plays the simulator's
  traces (any kid, wrong moves, repeats, «again») on the TypeScript rules and compares the state after every step; a
  `MISMATCH` is a bug in the rules or in the spec, and the trace goes to `out/`. `replay/<kind>.mjs` also tests what the small
  spec can't (`start`, the real tables and sizes) and may return `FINDING`s: real problems of the rules.
- **verify** (`verify.sh`): `quint verify` (Apalache) of `inv` bounded to `bound` steps, and a few witnesses (a counterexample
  within `depth` steps shows the state reachable). An inductive proof is not attempted: the specs keep lists, which Apalache
  can't start an inductive check from (`cards.in(…)` over lists is not practical). A run that doesn't end in 30 minutes
  says `TIMEOUT`. Sizes are in `kinds.json`.
- The specs shrink what the app has (3x3 maze, 2x2 boxes, a winning melody of 5, 3 strokes, 16 words); replay sets the same
  constant in a *copy* of the rules (`patchedRules`, under `out/`), never in the repo. A spec move is the rules' move or its
  refusal (`moved` says which): every spec has `lastMove`, `moved`, and `inv` / `neverX` names as `kinds.json` lists.
- A change to a game's rules: run `check` for it; a state field or a move that changes needs its spec and replay adapter too.
- **A move sent again means nothing**: every spec has it as an invariant (`repeatIsNull`: the move just accepted, sent again, is
  refused), and replay sends each accepted move a second time on the real rules and fails if it is taken (`repeatOk` in a
  replay adapter lists what a design can't tell: pairs alone, after a miss, where the same flip is a fresh one). It caught the
  old Echo (a wrong try carried only the melody's length, so two screens cost two hearts); Echo's moves now carry `seq`.
