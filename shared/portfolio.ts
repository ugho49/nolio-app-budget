import type { AccountKind } from "./accounts";
import { visibleGrouping } from "./money";

/** Comptes qui peuvent détenir des lignes (actions, ETF…) valorisées au cours. */
export const PORTFOLIO_KINDS = ["pea", "brokerage"] as const satisfies readonly AccountKind[];
export const hasPortfolio = (kind: AccountKind) => (PORTFOLIO_KINDS as readonly AccountKind[]).includes(kind);

/** Plafond des versements sur un PEA classique. */
export const PEA_CEILING_CENTS = 150_000_00;

/** Les cours et quantités sont stockés en millionièmes (entiers) : 687,58 € → 687_580_000. */
export const MICROS = 1_000_000;

/** Ligne d'un portefeuille. */
export type Position = {
  id: string;
  accountId: string;
  name: string;
  isin: string | null;
  /** Ticker Yahoo Finance (CW8.PA, AI.PA…) ; null = cours toujours saisi à la main. */
  symbol: string | null;
  quantityMicros: number;
  /** Prix de revient unitaire (frais inclus). */
  unitCostMicros: number;
  /** Date du premier achat (YYYY-MM-DD). */
  acquiredOn: string | null;
  /** auto : cours récupéré via le symbole ; manual : cours saisi à la main. */
  priceSource: "auto" | "manual";
  /** Dernier cours connu ; null tant qu'aucun cours n'a été obtenu. */
  priceMicros: number | null;
  /** Clôture de la veille, pour la variation du jour (cours auto seulement). */
  previousCloseMicros: number | null;
  priceAt: string | null;
  currency: string;
};

export type PortfolioSettings = {
  /** Liquidités non investies sur le compte. */
  cashCents: number;
  /** Total des versements (sert à la performance globale et au plafond du PEA). Null : non renseigné. */
  contributionsCents: number | null;
};

export type Portfolio = PortfolioSettings & { accountId: string; positions: Position[] };

export type PositionInput = Omit<Position, "id" | "accountId" | "previousCloseMicros" | "priceAt" | "currency">;

/** Montant en centimes de quantité × prix, tous deux en millionièmes. */
export const amountCents = (quantityMicros: number, priceMicros: number) =>
  Math.round((quantityMicros / MICROS) * (priceMicros / MICROS) * 100);

export type PositionLine = {
  position: Position;
  /** Valeur au dernier cours (au prix de revient tant que le cours est inconnu). */
  valueCents: number;
  costCents: number;
  gainCents: number;
  /** Plus/moins-value en % du prix de revient ; null si le prix de revient est nul. */
  gainPct: number | null;
  /** Part de la ligne dans le compte (liquidités comprises), entre 0 et 1. */
  weight: number;
  /** Variation depuis la clôture de la veille ; null si inconnue. */
  dayChangeCents: number | null;
  dayChangePct: number | null;
  priceKnown: boolean;
};

export type PortfolioSummary = {
  lines: PositionLine[];
  /** Valeur totale : lignes + liquidités. C'est le solde du compte dans le patrimoine. */
  totalCents: number;
  positionsCents: number;
  cashCents: number;
  costCents: number;
  /** Plus/moins-value latente des lignes. */
  gainCents: number;
  gainPct: number | null;
  dayChangeCents: number;
  dayChangePct: number | null;
  /** Performance par rapport aux versements, si renseignés. */
  performanceCents: number | null;
  performancePct: number | null;
};

const pct = (num: number, den: number) => (den > 0 ? num / den : null);

export function portfolioSummary(p: Pick<Portfolio, "positions" | "cashCents" | "contributionsCents">): PortfolioSummary {
  const raw = p.positions.map((position) => {
    const priceKnown = position.priceMicros != null;
    const price = position.priceMicros ?? position.unitCostMicros;
    const valueCents = amountCents(position.quantityMicros, price);
    const costCents = amountCents(position.quantityMicros, position.unitCostMicros);
    const prev = position.previousCloseMicros;
    const prevCents = priceKnown && prev != null ? amountCents(position.quantityMicros, prev) : null;
    return {
      position,
      valueCents,
      costCents,
      gainCents: valueCents - costCents,
      gainPct: pct(valueCents - costCents, costCents),
      dayChangeCents: prevCents == null ? null : valueCents - prevCents,
      dayChangePct: prevCents == null ? null : pct(valueCents - prevCents, prevCents),
      prevCents,
      priceKnown,
    };
  });
  const positionsCents = raw.reduce((s, l) => s + l.valueCents, 0);
  const totalCents = positionsCents + p.cashCents;
  const costCents = raw.reduce((s, l) => s + l.costCents, 0);
  const dayChangeCents = raw.reduce((s, l) => s + (l.dayChangeCents ?? 0), 0);
  const prevTotal = raw.reduce((s, l) => s + (l.prevCents ?? 0), 0);
  const performanceCents = p.contributionsCents != null ? totalCents - p.contributionsCents : null;
  return {
    lines: raw
      .map(({ prevCents: _p, ...l }) => ({ ...l, weight: totalCents > 0 ? l.valueCents / totalCents : 0 }))
      .sort((a, b) => b.valueCents - a.valueCents),
    totalCents,
    positionsCents,
    cashCents: p.cashCents,
    costCents,
    gainCents: positionsCents - costCents,
    gainPct: pct(positionsCents - costCents, costCents),
    dayChangeCents,
    dayChangePct: pct(dayChangeCents, prevTotal),
    performanceCents,
    performancePct: performanceCents != null ? pct(performanceCents, p.contributionsCents!) : null,
  };
}

/** Un portefeuille « actif » pilote le solde du compte dès qu'il a une ligne ou des liquidités. */
export const portfolioDrivesBalance = (p: Pick<Portfolio, "positions" | "cashCents">) =>
  p.positions.length > 0 || p.cashCents !== 0;

/**
 * Parse un nombre saisi à la française ("12", "1 234,5678", "0.5") en millionièmes.
 * Null si illisible ou plus de 6 décimales.
 */
export function parseMicros(input: string): number | null {
  const cleaned = input.replace(/[€\s  ]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,6})?$/.test(cleaned)) return null;
  const [int, dec = ""] = cleaned.split(".");
  return Number(int) * MICROS + Number(dec.padEnd(6, "0"));
}

export function microsToInput(micros: number | null | undefined) {
  if (micros == null) return "";
  return (micros / MICROS).toLocaleString("fr-FR", { maximumFractionDigits: 6, useGrouping: false });
}

const priceFormats = new Map<string, Intl.NumberFormat>();
/** Cours unitaire : 2 décimales, jusqu'à 4 pour les petits cours (33,5217 €). */
export function formatPrice(micros: number, currency = "EUR") {
  const key = currency;
  let f = priceFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat("fr-FR", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 4 });
    priceFormats.set(key, f);
  }
  return visibleGrouping(f.format(micros / MICROS));
}

export function formatQuantity(micros: number) {
  return visibleGrouping((micros / MICROS).toLocaleString("fr-FR", { maximumFractionDigits: 6 }));
}

export function formatPct(ratio: number | null, { signed = true } = {}) {
  if (ratio == null) return "–";
  const s = visibleGrouping((ratio * 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  return `${signed && ratio > 0 ? "+" : ""}${s} %`;
}

/** Code ISIN : 2 lettres pays, 9 caractères, 1 chiffre de contrôle (Luhn sur les lettres converties). */
export function isValidIsin(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) return false;
  const digits = isin
    .split("")
    .map((ch) => (/\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55)))
    .join("");
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Résultat de la recherche d'un titre. */
export type InstrumentMatch = {
  symbol: string;
  name: string;
  /** Place de cotation lisible (Paris, Amsterdam…). */
  exchange: string;
  type: string;
};

export type Quote = {
  symbol: string;
  priceMicros: number;
  previousCloseMicros: number | null;
  currency: string;
  /** Heure du dernier cours (ISO). */
  at: string;
  name: string | null;
};
