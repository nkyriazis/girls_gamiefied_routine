import { edgeDots } from '@shared/fun/boxes';

// Κουτάκια: where a finger is, and which free line it means. Pure, in the board's own units (a cell is CELL wide).
export const CELL = 100;
export const PAD = 50;

export interface Pt { x: number; y: number }

/** Where a dot (col, row) is drawn; `turned` swaps columns and rows, so a tall screen gets a tall board */
export const dotAt = (c: number, r: number, turned: boolean): Pt => ({ x: PAD + (turned ? r : c) * CELL, y: PAD + (turned ? c : r) * CELL });

export function edgeEnds(cols: number, rows: number, e: number, turned: boolean): [Pt, Pt] {
  const [a, b] = edgeDots(cols, rows, e);
  return [dotAt(a[0], a[1], turned), dotAt(b[0], b[1], turned)];
}

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The free line nearest the finger, if one is within `reach`; null off the board */
export function nearestFree(
  p: Pt, edges: (number | null)[], cols: number, rows: number, turned: boolean, reach: number
): number | null {
  let best: number | null = null;
  let bestD = reach;
  for (let e = 0; e < edges.length; e++) {
    if (edges[e] !== null) continue;
    const [a, b] = edgeEnds(cols, rows, e, turned);
    const d = distToSegment(p, a, b);
    if (d <= bestD) { best = e; bestD = d; }
  }
  return best;
}

/** Whether the board should be drawn turned: when that makes the boxes bigger */
export function shouldTurn(cols: number, rows: number, w: number, h: number): boolean {
  const size = (c: number, r: number) => Math.min(w / (c + 1), h / (r + 1));
  return size(rows, cols) > size(cols, rows) * 1.02;
}
