import { MAZE_DIRS, hasWall, type MazeDir, type MazeState } from '@shared/fun/maze';

// Maze for two: what the board works out from the state, apart from drawing it

export const FRUIT_PICTURES = ['strawberry', 'cherries', 'orange', 'grapes', 'apple'];
export const fruitOf = (cell: number) => FRUIT_PICTURES[cell % FRUIT_PICTURES.length];
export const ARROW: Record<MazeDir, string> = { up: '▲', down: '▼', left: '◀', right: '▶' };
export const KEY_DIR: Record<string, MazeDir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

/** How long the creature takes over a slide, in ms */
export const slideMs = (cells: number) => 140 + (cells - 1) * 85;

/** The dirs of a kid, in the order of a pad */
export const ownedBy = (s: MazeState, id: string): MazeDir[] => MAZE_DIRS.filter(d => s.owners[d].includes(id));

export interface PadCell { dir: MazeDir; col: number; row: number }
/** A kid's pad: only her directions, as a cross when she has both axes, else a line */
export function padOf(dirs: MazeDir[]): { cells: PadCell[]; cols: number; rows: number } {
  const v = dirs.filter(d => d === 'up' || d === 'down');
  const h = dirs.filter(d => d === 'left' || d === 'right');
  if (v.length && h.length) {
    const at = (d: MazeDir): [number, number] => d === 'up' ? [2, 1] : d === 'down' ? [2, 3] : d === 'left' ? [1, 2] : [3, 2];
    return { cells: dirs.map(d => ({ dir: d, col: at(d)[0], row: at(d)[1] })), cols: 3, rows: 3 };
  }
  if (h.length) return { cells: h.map((d, i) => ({ dir: d, col: i + 1, row: 1 })), cols: h.length, rows: 1 };
  return { cells: v.map((d, i) => ({ dir: d, col: 1, row: i + 1 })), cols: 1, rows: Math.max(1, v.length) };
}

/** The wall segments of the maze as one SVG path in cell units: each inner edge once, and the border */
export function wallPath(s: MazeState): string {
  const parts: string[] = [];
  for (let c = 0; c < s.w * s.h; c++) {
    const x = c % s.w;
    const y = Math.floor(c / s.w);
    if (hasWall(s, c, 'up')) parts.push(`M${x} ${y}h1`);
    if (hasWall(s, c, 'left')) parts.push(`M${x} ${y}v1`);
    if (x === s.w - 1 && hasWall(s, c, 'right')) parts.push(`M${x + 1} ${y}v1`);
    if (y === s.h - 1 && hasWall(s, c, 'down')) parts.push(`M${x} ${y + 1}h1`);
  }
  return parts.join('');
}
