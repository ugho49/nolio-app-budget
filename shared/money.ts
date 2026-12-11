/** Montants stockés en centimes (entiers) pour éviter les erreurs d'arrondi. */

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const eurRound = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

export function formatCents(cents: number, opts: { round?: boolean } = {}): string {
  return (opts.round ? eurRound : eur).format(cents / 100);
}

/**
 * Parse un montant saisi à la française : "29", "29,99", "1 200,50 €", "29.9€", "-12".
 * Retourne des centimes, ou null si illisible.
 */
export function parseAmountToCents(input: string): number | null {
  const cleaned = input
    .replace(/[€\s  ]/g, "")
    .replace(/eur(os?)?$/i, "")
    .replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(parseFloat(cleaned) * 100);
}
