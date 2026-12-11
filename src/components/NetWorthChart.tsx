import { formatCents } from "../../shared/money";

/** Petite courbe d'évolution du patrimoine net, sans dépendance. */
export function NetWorthChart({ points }: { points: { date: string; totalCents: number }[] }) {
  if (points.length < 2) {
    return (
      <p className="text-sm text-ink-muted">
        La courbe apparaîtra dès que tu auras mis à jour tes soldes à deux dates différentes.
      </p>
    );
  }
  const W = 320;
  const H = 110;
  const pad = 6;
  const xs = points.map((p) => new Date(p.date).getTime());
  const ys = points.map((p) => p.totalCents);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const sx = (x: number) => pad + ((x - x0) / (x1 - x0 || 1)) * (W - pad * 2);
  const sy = (y: number) => H - pad - ((y - y0) / (y1 - y0 || 1)) * (H - pad * 2);
  // Courbe en escalier : le patrimoine garde sa valeur jusqu'à la saisie suivante.
  let d = `M ${sx(xs[0])} ${sy(ys[0])}`;
  for (let i = 1; i < points.length; i++) d += ` H ${sx(xs[i])} V ${sy(ys[i])}`;
  const area = `${d} V ${H} H ${sx(xs[0])} Z`;
  const fmtDate = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" preserveAspectRatio="none" role="img" aria-label="Évolution du patrimoine">
        <defs>
          <linearGradient id="nw" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--color-mint)" stopOpacity="0.45" />
            <stop offset="1" stopColor="var(--color-mint)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#nw)" />
        <path d={d} fill="none" stroke="var(--color-forest)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-xs text-ink-muted">
        <span>{fmtDate(points[0].date)}</span>
        <span>
          min {formatCents(y0, { round: true })} · max {formatCents(y1, { round: true })}
        </span>
        <span>{fmtDate(points[points.length - 1].date)}</span>
      </figcaption>
    </figure>
  );
}
