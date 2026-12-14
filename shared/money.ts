/** Montants stockés en centimes (entiers) pour éviter les erreurs d'arrondi. */

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const eurRound = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

/**
 * Intl fr-FR sépare les milliers par une espace fine insécable (U+202F). Geist n'a pas ce glyphe :
 * le navigateur le prend dans une police de secours (SF Pro sur iPhone) où il est quasi invisible,
 * et « 125 426 € » se lit « 125426 € ». On le remplace par l'espace insécable classique (U+00A0),
 * que Geist dessine (un quart de cadratin) : le chiffre reste sur une ligne mais se lit par milliers.
 */
export function visibleGrouping(formatted: string): string {
  return formatted.replace(/\u202f/g, "\u00a0");
}

export function formatCents(cents: number, opts: { round?: boolean } = {}): string {
  return visibleGrouping((opts.round ? eurRound : eur).format(cents / 100));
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
