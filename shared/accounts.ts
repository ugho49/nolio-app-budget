export const ACCOUNT_KINDS = [
  "checking",
  "joint",
  "savings",
  "life_insurance",
  "pea",
  "per",
  "brokerage",
  "crypto",
  "real_estate",
  "loan",
  "other",
] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  checking: "Compte courant",
  joint: "Compte joint / commun",
  savings: "Épargne (livret)",
  life_insurance: "Assurance vie",
  pea: "PEA",
  per: "PER (épargne retraite)",
  brokerage: "Compte-titres",
  crypto: "Crypto",
  real_estate: "Bien immobilier",
  loan: "Prêt / crédit",
  other: "Autre",
};

/**
 * Types de comptes où le suivi mensuel des prélèvements a un sens. Prêts, PER, PEA, compte-titres,
 * assurance vie, crypto et immobilier n'ont pas de prélèvements à cocher : le suivi n'y est pas proposé.
 */
export const DEBIT_TRACKING_KINDS: readonly AccountKind[] = ["checking", "joint", "savings", "other"];

export function canTrackDebits(kind: AccountKind): boolean {
  return DEBIT_TRACKING_KINDS.includes(kind);
}

export type AssetGroup = "cash" | "savings" | "investments" | "real_estate" | "debts" | "other";

export const GROUP_LABELS: Record<AssetGroup, string> = {
  cash: "Liquidités",
  savings: "Épargne",
  investments: "Placements",
  real_estate: "Immobilier",
  other: "Autres actifs",
  debts: "Dettes",
};

export const GROUP_ORDER: AssetGroup[] = ["cash", "savings", "investments", "real_estate", "other", "debts"];

export function groupOf(kind: AccountKind): AssetGroup {
  switch (kind) {
    case "checking":
    case "joint":
      return "cash";
    case "savings":
      return "savings";
    case "life_insurance":
    case "pea":
    case "per":
    case "brokerage":
    case "crypto":
      return "investments";
    case "real_estate":
      return "real_estate";
    case "loan":
      return "debts";
    default:
      return "other";
  }
}

/**
 * Les prêts sont saisis en capital restant dû (positif) et comptent en négatif
 * dans le patrimoine net.
 */
/**
 * Un solde jamais saisi (ni calculé) est inconnu : on l'affiche comme tel au lieu de 0 €,
 * et il ne compte pas dans les totaux.
 */
export function balanceKnown(a: { balanceUpdatedAt: string | Date | null }): boolean {
  return a.balanceUpdatedAt !== null;
}

export function signedBalance(kind: AccountKind, balanceCents: number): number {
  return kind === "loan" ? -Math.abs(balanceCents) : balanceCents;
}

export const INSTITUTION_SUGGESTIONS = [
  "Crédit Mutuel",
  "Revolut",
  "Bourse Direct",
  "MAAF Vie",
  "Boursorama",
  "BNP Paribas",
  "Société Générale",
  "Crédit Agricole",
  "La Banque Postale",
  "Caisse d'Épargne",
  "Fortuneo",
  "Trade Republic",
  "Linxea",
];
