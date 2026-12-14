import { formatCents } from "../../shared/money";
import { balanceKnown, signedBalance, type AccountKind } from "../../shared/accounts";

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

/** Solde d'un compte (négatif pour un prêt), ou « Solde inconnu » s'il n'a jamais été saisi. */
export function AccountBalance({
  account,
  round,
  className = "",
}: {
  account: { kind: string; balanceCents: number; balanceUpdatedAt: string | null };
  round?: boolean;
  className?: string;
}) {
  if (!balanceKnown(account)) {
    return <span className={`shrink-0 text-sm whitespace-nowrap text-ink-muted ${className} font-normal`}>Solde inconnu</span>;
  }
  return <Money cents={signedBalance(account.kind as AccountKind, account.balanceCents)} round={round} className={className} />;
}
