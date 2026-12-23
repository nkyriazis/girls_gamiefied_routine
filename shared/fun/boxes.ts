import type { FunLevel, FunPlayer, FunRules, Random } from './types';

// Κουτάκια (🟦): dots and boxes. A kid draws one line between two dots; closing a box makes it hers and she plays
// again. Edges are numbered over the whole board: the horizontal ones row by row (rows + 1 rows of `cols`), then the
// vertical ones row by row (`rows` rows of cols + 1). The screen may draw the board turned; the state is one.

export interface BoxesState {
  cols: number;
  rows: number;
  ids: string[];                // the kids, in turn order; every other list says who by her place here
  edges: (number | null)[];     // who drew each line, null: free
  boxes: (number | null)[];     // who owns each box (row by row), null: open
  head: number[];               // boxes each kid started with
  turn: number;                 // whose turn
  last: number | null;          // the line drawn last
  over: boolean;
}

const SIZES: Record<FunLevel, [number, number]> = { 1: [4, 3], 2: [5, 4], 3: [6, 5] };
export const HEAD_START_MAX = 3;

export const edgeCount = (cols: number, rows: number) => (rows + 1) * cols + rows * (cols + 1);
/** The four lines round box (r, c): top, bottom, left, right */
export const boxEdges = (cols: number, rows: number, c: number, r: number): [number, number, number, number] => {
  const h = (rows + 1) * cols;
  return [r * cols + c, (r + 1) * cols + c, h + r * (cols + 1) + c, h + r * (cols + 1) + c + 1];
};
/** The two dots (col, row) a line joins */
export const edgeDots = (cols: number, rows: number, e: number): [[number, number], [number, number]] => {
  const h = (rows + 1) * cols;
  if (e < h) { const r = Math.floor(e / cols), c = e % cols; return [[c, r], [c + 1, r]]; }
  const k = e - h, r = Math.floor(k / (cols + 1)), c = k % (cols + 1);
  return [[c, r], [c, r + 1]];
};
export const scores = (s: BoxesState): number[] => s.ids.map((_, i) => s.boxes.filter(b => b === i).length);

/** Boxes at least two apart from each other (not even diagonal), picked at random */
function apart(cols: number, rows: number, n: number, random: Random): number[] {
  const free = Array.from({ length: cols * rows }, (_, i) => i);
  const picked: number[] = [];
  while (picked.length < n && free.length) {
    const i = Math.floor(random() * free.length) % free.length;
    const b = free.splice(i, 1)[0];
    picked.push(b);
    const bc = b % cols, br = Math.floor(b / cols);
    for (let k = free.length - 1; k >= 0; k--) {
      if (Math.abs((free[k] % cols) - bc) < 2 && Math.abs(Math.floor(free[k] / cols) - br) < 2) free.splice(k, 1);
    }
  }
  return picked;
}

export function boxesStart(players: FunPlayer[], level: FunLevel, random: Random): BoxesState {
  const [cols, rows] = SIZES[level] ?? SIZES[1];
  const edges: (number | null)[] = Array(edgeCount(cols, rows)).fill(null);
  const boxes: (number | null)[] = Array(cols * rows).fill(null);
  const grades = players.map(p => p.grade);
  const known = grades.filter((g): g is number => typeof g === 'number');
  const top = known.length ? Math.max(...known) : 0;
  const wanted = players.map(p => (typeof p.grade === 'number' ? Math.min(HEAD_START_MAX, Math.max(0, top - p.grade)) : 0));
  // A small board may not hold them all: the kid furthest behind is served first, and `head` says what each really got
  const owners: number[] = [];
  const left = [...wanted];
  while (Math.max(0, ...left) > 0) {
    const i = left.indexOf(Math.max(...left));
    owners.push(i);
    left[i]--;
  }
  let spots: number[] = [];
  for (let tries = 0; tries < 200 && spots.length < owners.length; tries++) {
    const found = apart(cols, rows, owners.length, random);
    if (found.length > spots.length) spots = found;
  }
  const head = players.map((_, i) => owners.slice(0, spots.length).filter(o => o === i).length);
  spots.forEach((b, k) => {
    boxes[b] = owners[k];
    for (const e of boxEdges(cols, rows, b % cols, Math.floor(b / cols))) edges[e] = owners[k];
  });
  return { cols, rows, ids: players.map(p => p.id), edges, boxes, head, turn: 0, last: null, over: false };
}

export function boxesMove(s: BoxesState, userId: string, move: unknown): BoxesState | null {
  if (s.over || s.ids[s.turn] !== userId) return null;
  if (typeof move !== 'object' || move === null || Array.isArray(move)) return null;
  const m = move as Record<string, unknown>;
  const edge = m.edge;
  if (m.type !== 'line' || typeof edge !== 'number' || !Number.isInteger(edge) || edge < 0 || edge >= s.edges.length) return null;
  if (s.edges[edge] !== null) return null;
  const edges = s.edges.slice();
  edges[edge] = s.turn;
  const boxes = s.boxes.slice();
  let closed = 0;
  for (let b = 0; b < boxes.length; b++) {
    if (boxes[b] !== null) continue;
    const sides = boxEdges(s.cols, s.rows, b % s.cols, Math.floor(b / s.cols));
    if (sides.includes(edge) && sides.every(e => edges[e] !== null)) { boxes[b] = s.turn; closed++; }
  }
  const over = boxes.every(b => b !== null);
  const turn = closed || over ? s.turn : (s.turn + 1) % s.ids.length;
  return { ...s, edges, boxes, turn, last: edge, over };
}

export const boxesRules: FunRules<BoxesState> = {
  players: { min: 2, max: 4 },
  start: boxesStart,
  move: boxesMove,
  over: s => s.over,
};
