import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatCents, visibleGrouping } from "../../shared/money";
import { PERIODS, niceTicks, spanMonths, windowSeries, type HistoryPoint, type PeriodId } from "../../shared/history";

const compact = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  notation: "compact",
  maximumFractionDigits: 2,
});
const axisMoney = (cents: number) => visibleGrouping(compact.format(cents / 100));
const ms = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fmt = (date: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(ms(date)).toLocaleDateString("fr-FR", { timeZone: "UTC", ...opts });
const localToday = () => new Date().toLocaleDateString("en-CA");

const H = 168;
const PAD = { top: 12, right: 12, bottom: 24, left: 52 };

/** Largeur réelle du conteneur, pour tracer en pixels (texte et traits non déformés). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Courbe d'évolution d'un solde (ou du patrimoine) en escalier : la valeur reste celle de la
 * dernière saisie jusqu'à la suivante. Choix de période, valeur au toucher, liste des valeurs.
 */
export function BalanceChart({
  points,
  title,
  emptyText = "Aucun solde saisi pour l'instant : la courbe démarrera à la première mise à jour.",
}: {
  points: HistoryPoint[];
  title: string;
  emptyText?: string;
}) {
  const today = localToday();
  const span = spanMonths(points, today);
  const periods = PERIODS.filter((p) => p.months === null || p.months < span);
  const [period, setPeriod] = useState<PeriodId>(span > 12 ? "1y" : "all");
  const active = periods.find((p) => p.id === period) ?? periods[periods.length - 1];
  const series = useMemo(() => windowSeries(points, active.months, today), [points, active.months, today]);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gradientId = useId();

  if (points.length === 0) return <p className="text-sm text-ink-muted">{emptyText}</p>;

  // Les saisies réelles (pas les bornes ajoutées pour la fenêtre) : ce sont elles qu'on pointe au toucher.
  const saisies = new Set(points.map((p) => p.date));
  const first = series[0];
  const last = series[series.length - 1];
  const delta = last.cents - first.cents;

  const x0 = ms(first.date);
  const x1 = ms(last.date);
  const values = series.map((p) => p.cents);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const [y0, y1] = [ticks[0], ticks[ticks.length - 1]];
  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const innerH = H - PAD.top - PAD.bottom;
  // Une seule date : la valeur s'étend sur toute la largeur, le point à droite.
  const sx = (date: string) => PAD.left + (x1 === x0 ? innerW : ((ms(date) - x0) / (x1 - x0)) * innerW);
  const sy = (cents: number) => PAD.top + innerH - ((cents - y0) / (y1 - y0 || 1)) * innerH;

  let line = `M ${x1 === x0 ? PAD.left : sx(first.date)} ${sy(first.cents)}`;
  for (const p of series.slice(1)) line += ` H ${sx(p.date)} V ${sy(p.cents)}`;
  if (x1 === x0) line += ` H ${sx(last.date)}`;
  const area = `${line} V ${PAD.top + innerH} H ${x1 === x0 ? PAD.left : sx(first.date)} Z`;

  const marks = series.filter((p) => saisies.has(p.date));
  const hovered = hover !== null ? marks[hover] : null;
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (marks.length === 0) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < marks.length; i++) if (Math.abs(sx(marks[i].date) - x) < Math.abs(sx(marks[best].date) - x)) best = i;
    setHover(best);
  };

  const sameYear = first.date.slice(0, 4) === last.date.slice(0, 4);
  const xLabel = (d: string) => fmt(d, sameYear ? { day: "numeric", month: "short" } : { month: "short", year: "2-digit" });

  return (
    <figure className="select-none">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-sm font-semibold">{title}</figcaption>
        {periods.length > 1 && (
          <div className="flex rounded-full bg-mint-50 p-0.5 text-xs" role="group" aria-label="Période">
            {periods.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                aria-pressed={p.id === active.id}
                className={`rounded-full px-3 py-1.5 font-medium transition ${
                  p.id === active.id ? "bg-surface text-forest shadow-sm dark:bg-forest/15" : "text-ink-muted"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* Au toucher, cette ligne affiche la valeur pointée : rien ne recouvre la courbe ni les boutons. */}
      <div className="mb-1 h-4 text-xs font-medium" aria-live="polite">
        {hovered ? (
          <span className="text-ink">
            <span className="tabular">{formatCents(hovered.cents)}</span>
            <span className="font-normal text-ink-muted"> · {fmt(hovered.date, { day: "numeric", month: "long", year: "numeric" })}</span>
          </span>
        ) : (
          series.length > 1 &&
          delta !== 0 && (
            <span className={delta > 0 ? "text-gain" : "text-danger"}>
              {delta > 0 ? "+" : ""}
              {formatCents(delta, { round: true })}{" "}
              <span className="font-normal text-ink-muted">
                {active.months === null
                  ? `depuis le ${fmt(first.date, { day: "numeric", month: "short", year: "numeric" })}`
                  : `sur ${active.label}`}
              </span>
            </span>
          )
        )}
      </div>
      <div ref={ref}>
        {width > 0 && (
          <svg
            width={width}
            height={H}
            className="block touch-pan-y"
            role="img"
            aria-label={`${title} : de ${formatCents(first.cents, { round: true })} à ${formatCents(last.cents, { round: true })}`}
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--color-mint)" stopOpacity="0.45" />
                <stop offset="1" stopColor="var(--color-mint)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={sy(t)} y2={sy(t)} stroke="var(--color-line)" strokeDasharray={t === 0 ? undefined : "2 4"} />
                <text x={PAD.left - 8} y={sy(t)} dy="0.32em" textAnchor="end" className="fill-ink-muted text-[11px] tabular">
                  {axisMoney(t)}
                </text>
              </g>
            ))}
            <path d={area} fill={`url(#${gradientId})`} />
            <path d={line} fill="none" stroke="var(--color-forest)" strokeWidth="2" strokeLinejoin="round" />
            {/* Points visibles tant qu'ils restent espacés ; sinon seule la courbe (le toucher pointe quand même). */}
            {marks.length <= 12 &&
              marks.map((p) => (
                <circle key={p.date} cx={sx(p.date)} cy={sy(p.cents)} r="3" fill="var(--color-forest)" stroke="var(--color-surface)" strokeWidth="2" />
              ))}
            <text x={PAD.left} y={H - 6} className="fill-ink-muted text-[11px]">
              {xLabel(first.date)}
            </text>
            {x1 !== x0 && (
              <text x={width - PAD.right} y={H - 6} textAnchor="end" className="fill-ink-muted text-[11px]">
                {last.date === today ? "Aujourd'hui" : xLabel(last.date)}
              </text>
            )}
            {hovered && (
              <g pointerEvents="none">
                <line x1={sx(hovered.date)} x2={sx(hovered.date)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--color-ink-muted)" strokeOpacity="0.4" />
                <circle cx={sx(hovered.date)} cy={sy(hovered.cents)} r="5" fill="var(--color-forest)" stroke="var(--color-surface)" strokeWidth="2" />
              </g>
            )}
          </svg>
        )}
      </div>
      {points.length === 1 && (
        <p className="mt-1 text-xs text-ink-muted">Un seul solde saisi pour l'instant : la courbe bougera à la prochaine mise à jour.</p>
      )}
      <details className="mt-2 text-xs text-ink-muted">
        <summary className="cursor-pointer">Voir les {points.length > 1 ? `${points.length} valeurs` : "valeurs"}</summary>
        <ul className="mt-2 max-h-48 divide-y divide-line/70 overflow-y-auto">
          {[...points].reverse().map((p) => (
            <li key={p.date} className="flex justify-between py-1.5">
              <span>{fmt(p.date, { day: "numeric", month: "long", year: "numeric" })}</span>
              <span className="font-medium text-ink tabular">{formatCents(p.cents)}</span>
            </li>
          ))}
        </ul>
      </details>
    </figure>
  );
}
