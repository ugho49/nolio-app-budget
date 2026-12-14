/** Écart entre deux cartes d'une colonne (gap-4). */
const GAP = 16;

/** Place chaque carte, dans l'ordre, sous la colonne la moins haute (rangement « en maçonnerie »). */
export function masonry(heights: number[], columns = 2): number[] {
  const totals = Array(columns).fill(0) as number[];
  return heights.map((h) => {
    const col = totals.indexOf(Math.min(...totals));
    totals[col] += h + GAP;
    return col;
  });
}
