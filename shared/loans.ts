import { monthsBetween, shiftMonth, type MonthKey } from "./month";

/** Caractéristiques d'un prêt amortissable à mensualités constantes. */
export type LoanTerms = {
  /** Capital emprunté. */
  principalCents: number;
  /** Taux nominal annuel en millièmes de pour cent (3,45 % → 3450). */
  annualRateMilli: number;
  durationMonths: number;
  /** Mois de la première échéance (YYYY-MM). */
  startMonth: MonthKey;
  /** Assurance emprunteur par mois (ne rembourse pas de capital). */
  insuranceCents: number;
};

const monthlyRate = (t: Pick<LoanTerms, "annualRateMilli">) => t.annualRateMilli / 100_000 / 12;

/** Mensualité hors assurance (capital + intérêts), arrondie au centime. */
export function monthlyPaymentCents(t: Pick<LoanTerms, "principalCents" | "annualRateMilli" | "durationMonths">): number {
  const r = monthlyRate(t);
  if (t.durationMonths <= 0) return 0;
  if (r === 0) return Math.round(t.principalCents / t.durationMonths);
  return Math.round((t.principalCents * r) / (1 - (1 + r) ** -t.durationMonths));
}

/**
 * Nombre d'échéances payées au mois donné : l'échéance d'un mois compte dès le début de ce mois
 * (le capital restant dû affiché est celui après l'échéance du mois).
 */
export function paidInstallments(t: Pick<LoanTerms, "startMonth" | "durationMonths">, month: MonthKey): number {
  return Math.min(t.durationMonths, Math.max(0, monthsBetween(t.startMonth, month) + 1));
}

/** Capital restant dû après k échéances (tableau d'amortissement à mensualités constantes). */
export function remainingAfter(t: Pick<LoanTerms, "principalCents" | "annualRateMilli" | "durationMonths">, k: number): number {
  if (k >= t.durationMonths) return 0;
  const r = monthlyRate(t);
  if (r === 0) return Math.round(t.principalCents * (1 - k / t.durationMonths));
  const payment = (t.principalCents * r) / (1 - (1 + r) ** -t.durationMonths);
  const remaining = t.principalCents * (1 + r) ** k - (payment * ((1 + r) ** k - 1)) / r;
  return Math.max(0, Math.round(remaining));
}

export type LoanSummary = {
  monthlyPaymentCents: number;
  /** Mensualité assurance comprise. */
  monthlyTotalCents: number;
  remainingCents: number;
  paidCount: number;
  remainingCount: number;
  /** Mois de la dernière échéance. */
  endMonth: MonthKey;
  /** Intérêts sur toute la durée (hors assurance). */
  totalInterestCents: number;
  /** Intérêts encore à payer. */
  remainingInterestCents: number;
};

export function loanSummary(t: LoanTerms, month: MonthKey): LoanSummary {
  const payment = monthlyPaymentCents(t);
  const paidCount = paidInstallments(t, month);
  const remainingCount = t.durationMonths - paidCount;
  const remainingCents = remainingAfter(t, paidCount);
  return {
    monthlyPaymentCents: payment,
    monthlyTotalCents: payment + t.insuranceCents,
    remainingCents,
    paidCount,
    remainingCount,
    endMonth: shiftMonth(t.startMonth, t.durationMonths - 1),
    totalInterestCents: Math.max(0, payment * t.durationMonths - t.principalCents),
    remainingInterestCents: Math.max(0, payment * remainingCount - remainingCents),
  };
}
