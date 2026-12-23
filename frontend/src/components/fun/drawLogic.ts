import { DRAW_CANVAS, DRAW_MAX_POINTS } from '@shared/fun/draw';

// Ζωγραφιές: the board's pure helpers

/** The pen's colours, by index (the rules know only the index) */
export const DRAW_PALETTE = ['#2b2b3b', '#e5484d', '#f5841f', '#f2c200', '#30a46c', '#3b82f6', '#8e4ec6', '#a5683a'];
/** The pen's widths on the 1000-wide canvas, by size index */
export const DRAW_WIDTHS = [9, 24];

const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;

/** Squared distance of point p from the segment a-b */
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const l = dist2(ax, ay, bx, by);
  if (l === 0) return dist2(px, py, ax, ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l));
  return dist2(px, py, ax + t * (bx - ax), ay + t * (by - ay));
}

/** Ramer-Douglas-Peucker on x,y,x,y… keeping the ends */
function rdp(pts: number[], eps: number): number[] {
  const n = pts.length / 2;
  if (n <= 2) return pts;
  const keep = new Array<boolean>(n).fill(false);
  keep[0] = keep[n - 1] = true;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, best = eps * eps;
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(pts[2 * i], pts[2 * i + 1], pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1]);
      if (d > best) { best = d; far = i; }
    }
    if (far >= 0) { keep[far] = true; stack.push([a, far], [far, b]); }
  }
  const out: number[] = [];
  keep.forEach((k, i) => { if (k) out.push(pts[2 * i], pts[2 * i + 1]); });
  return out;
}

/** A finished line as whole numbers on the canvas, at most DRAW_MAX_POINTS points: simplified more and more until it fits */
export function simplifyStroke(pts: number[]): number[] {
  const clamped = pts.map((v, i) => Math.max(0, Math.min(i % 2 ? DRAW_CANVAS.h : DRAW_CANVAS.w, Math.round(v))));
  let eps = 2;
  let out = rdp(clamped, eps);
  while (out.length > DRAW_MAX_POINTS * 2) { eps *= 1.5; out = rdp(clamped, eps); }
  return out.length >= 2 ? out : clamped.slice(0, 2);
}

/** The SVG path of x,y,x,y… (a single point is a dot) */
export function pathOf(pts: number[]): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0]} ${pts[1]}`;
  if (pts.length === 2) return `${d}L${pts[0]} ${pts[1]}`;
  for (let i = 2; i < pts.length; i += 2) d += `L${pts[i]} ${pts[i + 1]}`;
  return d;
}
