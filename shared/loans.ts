import { monthsBetween, shiftMonth, type MonthKey } from "./month";

/** Palier à mensualité fixée (prêt lissé ou modulable) : `months` échéances de `paymentCents` (hors assurance). */
export type LoanStep = { months: number; paymentCents: number };

/** Caractéristiques d'un prêt amortissable. */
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
  /**
   * Paliers à mensualité fixée, dans l'ordre, depuis la première échéance (vide pour un prêt à mensualités
   * constantes). Les échéances qui suivent le dernier palier sont à mensualité constante, calculée pour
   * finir de rembourser le capital à la date prévue.
   */
  steps: LoanStep[];
};

/** Une ligne du tableau d'amortissement. */
export type Installment = {
  month: MonthKey;
  /** Capital dû avant l'échéance. */
  remainingBeforeCents: number;
  /** Mensualité hors assurance (capital + intérêts). */
  paymentCents: number;
  interestCents: number;
  principalCents: number;
  /** Capital restant dû après l'échéance. */
  remainingAfterCents: number;
};

/** Intérêts d'un mois sur un capital, arrondis au centime comme sur un tableau d'amortissement bancaire. */
const monthlyInterest = (remainingCents: number, annualRateMilli: number) =>
  Math.round((remainingCents * annualRateMilli) / 1_200_000);

/** Mensualité constante (hors assurance) qui rembourse `principalCents` en `months` échéances, arrondie au centime. */
export function levelPaymentCents(principalCents: number, annualRateMilli: number, months: number): number {
  if (months <= 0) return 0;
  const r = annualRateMilli / 1_200_000;
  if (r === 0) return Math.round(principalCents / months);
  return Math.round((principalCents * r) / (1 - (1 + r) ** -months));
}

/**
 * Nombre maximal de paliers saisis (le dernier, calculé, n'est pas compté). Assez pour un prêt modulable
 * qui change de mensualité chaque année sur une longue durée.
 */
export const MAX_LOAN_STEPS = 24;

/** Nombre d'échéances couvertes par les paliers à mensualité fixée. */
export const stepsMonths = (steps: LoanStep[]) => steps.reduce((n, s) => n + s.months, 0);

/** Nombre de paliers du prêt : ceux saisis, plus le dernier s'il est calculé (paliers plus courts que le prêt). */
export const loanStepCount = (t: Pick<LoanTerms, "steps" | "durationMonths">) =>
  t.steps.length + (stepsMonths(t.steps) < t.durationMonths ? 1 : 0);

/**
 * Tableau d'amortissement, calculé comme les banques : chaque mois, intérêts = capital dû × taux / 12 arrondi
 * au centime, le reste de la mensualité rembourse du capital, et la dernière échéance solde le capital restant
 * (elle diffère donc de quelques centimes). Les paliers fixent la mensualité de leurs échéances ; après eux, la
 * mensualité est recalculée une fois pour finir à la date prévue.
 */
export function amortizationSchedule(t: LoanTerms): Installment[] {
  const fixed: number[] = t.steps.flatMap((s) => Array<number>(s.months).fill(s.paymentCents));
  const rows: Installment[] = [];
  let remaining = t.principalCents;
  let level: number | null = null;
  for (let i = 0; i < t.durationMonths; i++) {
    const interestCents = monthlyInterest(remaining, t.annualRateMilli);
    let payment: number;
    if (i < fixed.length) payment = fixed[i]!;
    else payment = level ??= levelPaymentCents(remaining, t.annualRateMilli, t.durationMonths - i);
    let principalCents = payment - interestCents;
    if (i === t.durationMonths - 1 || principalCents > remaining) principalCents = remaining;
    rows.push({
      month: shiftMonth(t.startMonth, i),
      remainingBeforeCents: remaining,
      paymentCents: principalCents + interestCents,
      interestCents,
      principalCents,
      remainingAfterCents: remaining - principalCents,
    });
    remaining -= principalCents;
    if (remaining === 0) break;
  }
  return rows;
}

/**
 * Nombre d'échéances payées au mois donné : l'échéance d'un mois compte dès le début de ce mois
 * (le capital restant dû affiché est celui après l'échéance du mois).
 */
export function paidInstallments(t: Pick<LoanTerms, "startMonth" | "durationMonths">, month: MonthKey): number {
  return Math.min(t.durationMonths, Math.max(0, monthsBetween(t.startMonth, month) + 1));
}

/** Capital restant dû après k échéances. */
export function remainingAfter(t: LoanTerms, k: number, schedule = amortizationSchedule(t)): number {
  if (k <= 0) return t.principalCents;
  return schedule[Math.min(k, schedule.length) - 1]?.remainingAfterCents ?? 0;
}

export type LoanSummary = {
  /** Mensualité hors assurance de l'échéance du mois (la première si le prêt n'a pas commencé). */
  monthlyPaymentCents: number;
  /** Mensualité assurance comprise. */
  monthlyTotalCents: number;
  remainingCents: number;
  paidCount: number;
  remainingCount: number;
  /** Mois de la dernière échéance. */
  endMonth: MonthKey;
  /** Prochain changement de mensualité (changement de palier), s'il y en a un. */
  nextChange: { month: MonthKey; paymentCents: number } | null;
  /** Intérêts sur toute la durée (hors assurance). */
  totalInterestCents: number;
  /** Intérêts encore à payer. */
  remainingInterestCents: number;
};

export function loanSummary(t: LoanTerms, month: MonthKey): LoanSummary {
  const schedule = amortizationSchedule(t);
  const paidCount = Math.min(paidInstallments(t, month), schedule.length);
  const current = schedule[Math.max(0, paidCount - 1)];
  const payment = paidCount >= schedule.length ? 0 : (current?.paymentCents ?? 0);
  // La dernière échéance, qui solde le capital à quelques centimes près, n'est pas un changement de palier.
  const change = schedule.slice(paidCount, -1).find((r) => r.paymentCents !== current?.paymentCents);
  const sumInterest = (rows: Installment[]) => rows.reduce((s, r) => s + r.interestCents, 0);
  return {
    monthlyPaymentCents: payment,
    monthlyTotalCents: payment > 0 ? payment + t.insuranceCents : 0,
    remainingCents: remainingAfter(t, paidCount, schedule),
    paidCount,
    remainingCount: schedule.length - paidCount,
    endMonth: schedule.at(-1)?.month ?? t.startMonth,
    nextChange: change ? { month: change.month, paymentCents: change.paymentCents } : null,
    totalInterestCents: sumInterest(schedule),
    remainingInterestCents: sumInterest(schedule.slice(paidCount)),
  };
}
