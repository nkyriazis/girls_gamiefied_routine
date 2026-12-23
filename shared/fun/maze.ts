import type { FunLevel, FunPlayer, FunRules, Random } from './types';

// Λαβύρινθος (🌀), Maze for two: one little creature in a maze. Each kid owns some of the four directions, so nobody
// can finish alone. Together they collect the fruit, and the door opens once all of it is in. Won together, always.
// A move slides the creature until a wall, a side opening, a fruit or the door.

export type MazeDir = 'up' | 'down' | 'left' | 'right';
export const MAZE_DIRS: MazeDir[] = ['up', 'down', 'left', 'right'];

export interface MazeState {
  w: number;
  h: number;
  /** Per cell (row by row), the sides that have a wall: WALL_BIT of each direction */
  walls: number[];
  /** The creature's cell */
  at: number;
  /** The cells of the last slide, from where it started to where it stopped (for the animation) */
  path: number[];
  /** The cells that still have fruit */
  fruit: number[];
  /** How many fruit there were at the start */
  fruitTotal: number;
  door: number;
  /** Who may press which direction */
  owners: Record<MazeDir, string[]>;
  moves: number;
  done: boolean;
}

export const WALL_BIT: Record<MazeDir, number> = { up: 1, right: 2, down: 4, left: 8 };
const OPPOSITE: Record<MazeDir, MazeDir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const SIDES: Record<MazeDir, MazeDir[]> = { up: ['left', 'right'], down: ['left', 'right'], left: ['up', 'down'], right: ['up', 'down'] };
export const MAZE_SIZES: Record<FunLevel, { w: number; h: number; fruit: number }> = {
  1: { w: 7, h: 5, fruit: 3 }, 2: { w: 9, h: 7, fruit: 4 }, 3: { w: 13, h: 9, fruit: 5 }
};

const delta = (s: { w: number }, d: MazeDir) => (d === 'up' ? -s.w : d === 'down' ? s.w : d === 'left' ? -1 : 1);
export const hasWall = (s: { walls: number[] }, cell: number, d: MazeDir) => (s.walls[cell] & WALL_BIT[d]) !== 0;

/** Who owns which direction, as evenly as it goes */
export function ownersFor(ids: string[]): Record<MazeDir, string[]> {
  const o: Record<MazeDir, string[]> = { up: [], down: [], left: [], right: [] };
  const n = ids.length;
  if (n === 1) { for (const d of MAZE_DIRS) o[d].push(ids[0]); return o; }
  if (n === 2) { o.up.push(ids[0]); o.down.push(ids[0]); o.left.push(ids[1]); o.right.push(ids[1]); return o; }
  if (n === 3) { o.up.push(ids[0]); o.down.push(ids[0]); o.left.push(ids[1]); o.right.push(ids[2]); return o; }
  MAZE_DIRS.forEach((d, i) => o[d].push(ids[i]));
  ids.slice(4).forEach((id, i) => o[MAZE_DIRS[i]].push(id));
  return o;
}

function build(w: number, h: number, random: Random): number[] {
  const walls = new Array<number>(w * h).fill(15);
  const seen = new Array<boolean>(w * h).fill(false);
  const open = (a: number, d: MazeDir) => { walls[a] &= ~WALL_BIT[d]; walls[a + delta({ w }, d)] &= ~WALL_BIT[OPPOSITE[d]]; };
  const inside = (c: number, d: MazeDir) =>
    !((d === 'up' && c < w) || (d === 'down' && c >= w * (h - 1)) || (d === 'left' && c % w === 0) || (d === 'right' && c % w === w - 1));
  const stack = [Math.floor(random() * w * h)];
  seen[stack[0]] = true;
  while (stack.length) {
    const c = stack[stack.length - 1];
    const next = MAZE_DIRS.filter(d => inside(c, d) && !seen[c + delta({ w }, d)]);
    if (!next.length) { stack.pop(); continue; }
    const d = next[Math.floor(random() * next.length)];
    open(c, d);
    seen[c + delta({ w }, d)] = true;
    stack.push(c + delta({ w }, d));
  }
  // A few walls come down, so there are loops
  for (let n = Math.round(w * h / 9), tries = 0; n > 0 && tries < 200; tries++) {
    const c = Math.floor(random() * w * h);
    const d = MAZE_DIRS[Math.floor(random() * 4)];
    if (inside(c, d) && hasWall({ walls }, c, d)) { open(c, d); n--; }
  }
  return walls;
}

const exits = (walls: number[], c: number) => MAZE_DIRS.filter(d => !hasWall({ walls }, c, d)).length;

export function mazeStart(ids: string[], level: FunLevel, random: Random): MazeState {
  const { w, h, fruit: count } = MAZE_SIZES[level];
  for (;;) {
    const walls = build(w, h, random);
    const cells = Array.from({ length: w * h }, (_, i) => i);
    const at = cells[Math.floor(random() * cells.length)];
    // The door is a dead end, far from the start and in another row and column, so both axes are needed
    const ends = cells.filter(c => exits(walls, c) === 1 && c !== at && Math.floor(c / w) !== Math.floor(at / w) && c % w !== at % w);
    if (!ends.length) continue;
    const dist = (c: number) => Math.abs(Math.floor(c / w) - Math.floor(at / w)) + Math.abs((c % w) - (at % w));
    ends.sort((a, b) => dist(b) - dist(a));
    const door = ends[Math.floor(random() * Math.min(3, ends.length))];
    const pool = cells.filter(c => c !== at && c !== door);
    const fruit: number[] = [];
    while (fruit.length < count) fruit.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    fruit.sort((a, b) => a - b);
    return { w, h, walls, at, path: [at], fruit, fruitTotal: count, door, owners: ownersFor(ids), moves: 0, done: false };
  }
}

/** Where a slide from the creature's cell in `dir` stops, or null when the first step is blocked */
export function slide(s: MazeState, dir: MazeDir): number[] | null {
  const path = [s.at];
  let cur = s.at;
  for (;;) {
    if (hasWall(s, cur, dir)) break;
    const next = cur + delta(s, dir);
    if (next === s.door && s.fruit.length > 0) break; // the door is shut
    cur = next;
    path.push(cur);
    if (cur === s.door || s.fruit.includes(cur)) break;
    if (SIDES[dir].some(side => !hasWall(s, cur, side))) break;
  }
  return path.length > 1 ? path : null;
}

const isDir = (d: unknown): d is MazeDir => typeof d === 'string' && (MAZE_DIRS as string[]).includes(d);

export const mazeRules: FunRules<MazeState> = {
  players: { min: 1, max: 6 },
  start: (players: FunPlayer[], level, random) => mazeStart(players.map(p => p.id), level, random),
  move(state, userId, move) {
    if (state.done || typeof move !== 'object' || move === null) return null;
    const m = move as { type?: unknown; dir?: unknown; from?: unknown };
    if (m.type !== 'go' || !isDir(m.dir) || m.from !== state.at) return null;
    if (!state.owners[m.dir].includes(userId)) return null;
    const path = slide(state, m.dir);
    if (!path) return null;
    const at = path[path.length - 1];
    const fruit = state.fruit.filter(c => c !== at);
    return { ...state, at, path, fruit, moves: state.moves + 1, done: at === state.door && fruit.length === 0 };
  },
  over: s => s.done
};
