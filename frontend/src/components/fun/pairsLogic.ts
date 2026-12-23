/** The columns that make the cards largest in a w x h box for n cards (square cards, gap g) */
export function pairsGrid(n: number, w: number, h: number, g: number): { cols: number; rows: number; size: number } {
  let best = { cols: Math.max(1, Math.ceil(Math.sqrt(n))), rows: 1, size: 0 };
  best.rows = Math.ceil(n / best.cols);
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const size = Math.min((w - (cols - 1) * g) / cols, (h - (rows - 1) * g) / rows);
    if (size > best.size) best = { cols, rows, size };
  }
  return { ...best, size: Math.max(20, Math.floor(best.size)) };
}
