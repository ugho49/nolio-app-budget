import { formatCents } from "../../shared/money";

/** Montant formaté ; null = montant pas encore connu, affiché « ? € ». */
export function Money({ cents, round, className = "" }: { cents: number | null; round?: boolean; className?: string }) {
  if (cents === null) {
    return (
      <span className={`tabular shrink-0 whitespace-nowrap ${className} text-ink-muted`} title="Montant inconnu">
        ? €
      </span>
    );
  }
  return <span className={`tabular shrink-0 whitespace-nowrap ${className}`}>{formatCents(cents, { round })}</span>;
}
