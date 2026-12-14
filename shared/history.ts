/** Fenêtres de temps proposées au-dessus des courbes d'évolution. */
export const PERIODS = [
  { id: "3m", label: "3 mois", months: 3 },
  { id: "1y", label: "1 an", months: 12 },
  { id: "all", label: "Tout", months: null },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

export type HistoryPoint = { date: string; cents: number };

/** "YYYY-MM-DD" décalé de n mois (jour borné à la fin du mois). */
export function shiftDate(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/**
 * Points à tracer pour une fenêtre se terminant aujourd'hui. Le solde garde sa valeur jusqu'à la
 * saisie suivante : la fenêtre commence par le dernier solde connu avant elle et finit par la
 * valeur actuelle prolongée jusqu'à aujourd'hui. Les points sont triés et datés au plus tôt
 * à la première saisie (avant, le solde est inconnu : rien n'est tracé).
 */
export function windowSeries(points: HistoryPoint[], months: number | null, today: string): HistoryPoint[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return [];
  const from = months === null ? sorted[0].date : shiftDate(today, -months);
  const out: HistoryPoint[] = [];
  const before = sorted.filter((p) => p.date <= from).at(-1);
  if (before) out.push({ date: from, cents: before.cents });
  for (const p of sorted) if (p.date > from && p.date <= today) out.push(p);
  const last = out.at(-1);
  if (last && last.date < today) out.push({ date: today, cents: last.cents });
  return out;
}

/** Nombre de mois couverts par l'historique jusqu'à aujourd'hui (arrondi au-dessus). */
export function spanMonths(points: HistoryPoint[], today: string): number {
  if (points.length === 0) return 0;
  const first = points.reduce((m, p) => (p.date < m ? p.date : m), points[0].date);
  let n = 0;
  while (shiftDate(first, n) < today) n++;
  return n;
}

/** Graduations « rondes » (1, 2, 2,5, 5 × 10ⁿ) couvrant [min, max]. */
export function niceTicks(min: number, max: number, count = 3): number[] {
  if (min === max) {
    const pad = Math.max(Math.abs(min) * 0.05, 100);
    return niceTicks(min - pad, max + pad, count);
  }
  const raw = (max - min) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) ticks.push(Math.round(v));
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}
