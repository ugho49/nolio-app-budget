import { describe, expect, it } from "vitest";
import { loanInput } from "../worker/routes/validation";
import {
  MAX_LOAN_STEPS,
  loanStepCount,
  amortizationSchedule,
  levelPaymentCents,
  loanSummary,
  paidInstallments,
  remainingAfter,
  type LoanTerms,
} from "../shared/loans";

const immo: LoanTerms = {
  principalCents: 200_000_00,
  annualRateMilli: 3450, // 3,45 %
  durationMonths: 240,
  startMonth: "2024-01",
  insuranceCents: 30_00,
  steps: [],
};

/*
 * Les deux prêts ci-dessous sont fictifs mais construits comme un couple de prêts immobiliers lissés réels :
 * un prêt classique sur 15 ans et un prêt sur 25 ans dont la mensualité est basse tant que le premier court,
 * puis monte quand il s'arrête. Les valeurs attendues viennent d'un tableau calculé à part avec la méthode des
 * banques (intérêts du mois arrondis au centime, dernière échéance ajustée), méthode vérifiée au centime près
 * sur de vrais tableaux d'amortissement.
 */
const classique: LoanTerms = {
  principalCents: 140_000_00,
  annualRateMilli: 1100, // 1,10 %
  durationMonths: 180,
  startMonth: "2020-12",
  insuranceCents: 0,
  steps: [],
};
const lisse: LoanTerms = {
  principalCents: 120_000_00,
  annualRateMilli: 1300, // 1,30 %
  durationMonths: 300,
  startMonth: "2020-12",
  insuranceCents: 15_00,
  steps: [{ months: 180, paymentCents: 220_00 }],
};

describe("prêts", () => {
  it("computes the constant monthly payment", () => {
    // 200 000 € à 3,45 % sur 20 ans : 1 154,79 € par mois (hors assurance).
    expect(levelPaymentCents(200_000_00, 3450, 240)).toBe(1154_79);
    expect(levelPaymentCents(200_000_00, 0, 240)).toBe(833_33);
    expect(loanSummary(immo, "2024-01").monthlyPaymentCents).toBe(1154_79);
  });

  it("amortizes the capital down to zero", () => {
    expect(remainingAfter(immo, 0)).toBe(200_000_00);
    expect(remainingAfter(immo, 240)).toBe(0);
    // À mi-parcours il reste plus de la moitié : on rembourse surtout des intérêts au début.
    expect(remainingAfter(immo, 120)).toBeGreaterThan(100_000_00);
    // Première échéance : 575 € d'intérêts, le reste rembourse du capital.
    expect(remainingAfter(immo, 1)).toBe(200_000_00 - (1154_79 - 575_00));
    // Sans intérêts : 833,33 € par mois, la dernière échéance solde les centimes restants.
    const zero = { ...immo, annualRateMilli: 0 };
    expect(remainingAfter(zero, 60)).toBe(200_000_00 - 60 * 833_33);
    expect(amortizationSchedule(zero).at(-1)!.paymentCents).toBe(200_000_00 - 239 * 833_33);
  });

  it("follows a bank amortization table to the cent, month after month", () => {
    const rows = amortizationSchedule(classique);
    expect(rows).toHaveLength(180);
    expect(rows[0]).toEqual({
      month: "2020-12",
      remainingBeforeCents: 140_000_00,
      paymentCents: 844_06,
      interestCents: 128_33,
      principalCents: 715_73,
      remainingAfterCents: 139_284_27,
    });
    expect(rows[1]).toMatchObject({ remainingBeforeCents: 139_284_27, interestCents: 127_68, principalCents: 716_38 });
    // Les intérêts sont arrondis chaque mois : le capital dû dérive de la formule théorique, comme à la banque.
    expect(rows[73]).toMatchObject({ month: "2027-01", remainingBeforeCents: 85_989_74, interestCents: 78_82, principalCents: 765_24 });
    // La dernière échéance solde le capital restant, à quelques centimes de la mensualité.
    expect(rows[179]).toMatchObject({ month: "2035-11", remainingBeforeCents: 844_07, principalCents: 844_07, interestCents: 77, paymentCents: 844_84 });
    expect(rows.reduce((s, r) => s + r.interestCents, 0)).toBe(11_931_58);
  });

  it("handles a smoothed loan with a fixed first step and a computed second one", () => {
    const rows = amortizationSchedule(lisse);
    expect(rows).toHaveLength(300);
    expect(rows[0]).toMatchObject({ paymentCents: 220_00, interestCents: 130_00, principalCents: 90_00 });
    expect(rows[73]).toMatchObject({ month: "2027-01", remainingBeforeCents: 113_167_08, interestCents: 122_60, principalCents: 97_40 });
    expect(rows[179]).toMatchObject({ month: "2035-11", remainingBeforeCents: 102_232_55, paymentCents: 220_00 });
    // Après le palier, la mensualité est recalculée pour finir à la date prévue.
    expect(rows[180]).toMatchObject({ month: "2035-12", remainingBeforeCents: 102_123_30, paymentCents: 908_00, interestCents: 110_63 });
    expect(rows[299]).toMatchObject({ month: "2045-11", remainingBeforeCents: 907_40, paymentCents: 907_40 + 98, remainingAfterCents: 0 });
    expect(rows.reduce((s, r) => s + r.interestCents, 0)).toBe(28_560_38);

    // Sans les paliers, le capital dû serait faux de plusieurs milliers d'euros.
    expect(remainingAfter({ ...lisse, steps: [] }, 73)).toBeLessThan(remainingAfter(lisse, 73) - 10_000_00);
  });

  it("counts installments paid by month, the current month included", () => {
    expect(paidInstallments(immo, "2023-12")).toBe(0);
    expect(paidInstallments(immo, "2024-01")).toBe(1);
    expect(paidInstallments(immo, "2026-12")).toBe(36);
    expect(paidInstallments(immo, "2050-01")).toBe(240);
  });

  it("summarizes the loan for a month", () => {
    const s = loanSummary(immo, "2026-12");
    expect(s).toMatchObject({ monthlyPaymentCents: 1154_79, monthlyTotalCents: 1184_79, paidCount: 36, remainingCount: 204, endMonth: "2043-12", nextChange: null });
    expect(s.remainingCents).toBe(remainingAfter(immo, 36));

    const l = loanSummary(lisse, "2026-12");
    expect(l).toMatchObject({
      monthlyPaymentCents: 220_00,
      monthlyTotalCents: 235_00,
      paidCount: 73,
      remainingCount: 227,
      endMonth: "2045-11",
      remainingCents: 113_167_08,
      nextChange: { month: "2035-12", paymentCents: 908_00 },
    });
    // Sur le dernier palier, plus de changement annoncé (la dernière échéance ajustée n'en est pas un).
    expect(loanSummary(lisse, "2040-01")).toMatchObject({ monthlyPaymentCents: 908_00, nextChange: null });
    // Prêt soldé.
    expect(loanSummary(lisse, "2046-01")).toMatchObject({ monthlyPaymentCents: 0, monthlyTotalCents: 0, remainingCents: 0, remainingCount: 0 });
  });

  it("accepts a modular loan with a payment change every year", () => {
    // 24 paliers d'un an, mensualité en hausse de 10 € par an, puis la dernière année calculée.
    const steps = Array.from({ length: MAX_LOAN_STEPS }, (_, i) => ({ months: 12, paymentCents: 500_00 + i * 10_00 }));
    const modulable: LoanTerms = { ...immo, principalCents: 150_000_00, annualRateMilli: 1470, durationMonths: 300, steps };
    expect(loanInput.safeParse(modulable).success).toBe(true);
    expect(loanInput.safeParse({ ...modulable, steps: [...steps, { months: 1, paymentCents: 500_00 }] }).success).toBe(false);

    const rows = amortizationSchedule(modulable);
    expect(rows).toHaveLength(300);
    expect(rows[12]!.paymentCents).toBe(510_00);
    expect(rows[287]!.paymentCents).toBe(730_00);
    expect(rows.at(-1)!.remainingAfterCents).toBe(0);
  });

  it("accepts steps covering the whole loan, the last installment settling the cents", () => {
    // Les deux paliers du tableau de la banque saisis tels quels : même résultat que le dernier calculé.
    const full: LoanTerms = { ...lisse, steps: [...lisse.steps, { months: 120, paymentCents: 908_00 }] };
    expect(loanInput.safeParse(full).success).toBe(true);
    expect(amortizationSchedule(full)).toEqual(amortizationSchedule(lisse));
    expect(loanInput.safeParse({ ...full, steps: [...full.steps, { months: 1, paymentCents: 908_00 }] }).success).toBe(false);
  });

  it("counts the steps shown on the loan card, the computed last one included", () => {
    expect(loanStepCount(immo)).toBe(1);
    // Un palier saisi, le second calculé.
    expect(loanStepCount(lisse)).toBe(2);
    // Les deux paliers saisis : pas de troisième.
    expect(loanStepCount({ ...lisse, steps: [...lisse.steps, { months: 120, paymentCents: 908_00 }] })).toBe(2);
  });
});
