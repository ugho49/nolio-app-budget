/** Mois au format "YYYY-MM". */
export type MonthKey = string;

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function currentMonth(timeZone = "Europe/Paris", now = new Date()): MonthKey {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value;
  return `${y}-${m}`;
}

export function todayDay(timeZone = "Europe/Paris", now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone, day: "numeric" }).format(now));
}

export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function daysInMonth(month: MonthKey): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthLabel(month: MonthKey): string {
  const [y, m] = month.split("-").map(Number);
  const s = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Nombre de mois de `from` à `to` (négatif si `to` est avant). */
export function monthsBetween(from: MonthKey, to: MonthKey): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

export type Schedule = { intervalMonths: number; startMonth: MonthKey };

/** Un prélèvement récurrent tombe-t-il ce mois-ci ? (à partir de startMonth, tous les intervalMonths mois) */
export function occursIn(schedule: Schedule, month: MonthKey): boolean {
  const d = monthsBetween(schedule.startMonth, month);
  return d >= 0 && d % Math.max(1, schedule.intervalMonths) === 0;
}

/** Prochain mois (>= from) où le prélèvement tombe. */
export function nextOccurrence(schedule: Schedule, from: MonthKey): MonthKey {
  const d = monthsBetween(schedule.startMonth, from);
  if (d <= 0) return schedule.startMonth;
  const step = Math.max(1, schedule.intervalMonths);
  return shiftMonth(schedule.startMonth, Math.ceil(d / step) * step);
}

/** Jour effectif d'une ligne dans un mois donné (fin de mois, ou jour ramené au dernier jour des mois courts). */
export function effectiveDay(e: { dayOfMonth: number | null; lastDay: boolean }, month: MonthKey): number | null {
  const last = daysInMonth(month);
  if (e.lastDay) return last;
  return e.dayOfMonth ? Math.min(e.dayOfMonth, last) : null;
}

export const INTERVALS = [1, 2, 3, 6, 12] as const;
export const INTERVAL_LABELS: Record<number, string> = {
  1: "Tous les mois",
  2: "Tous les 2 mois",
  3: "Tous les 3 mois",
  6: "Tous les 6 mois",
  12: "Tous les ans",
};

/** "déc. 2026" : pour les listes déroulantes étroites. */
export function monthShortLabel(month: MonthKey): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

/** "lundi 21 décembre" (avec l'année si ce n'est pas celle de `thisMonth`). */
export function fullDateLabel(month: MonthKey, day: number, thisMonth: MonthKey = currentMonth()): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(month.slice(0, 4) !== thisMonth.slice(0, 4) ? { year: "numeric" } : {}),
  }).format(new Date(Date.UTC(y, m - 1, day)));
}
