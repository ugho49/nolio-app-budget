import { formatCents } from "../../shared/money";

export function Money({ cents, round, className = "" }: { cents: number; round?: boolean; className?: string }) {
  return <span className={`tabular shrink-0 whitespace-nowrap ${className}`}>{formatCents(cents, { round })}</span>;
}
