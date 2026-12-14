import { describe, expect, it } from "vitest";
import { loanSummary, monthlyPaymentCents, paidInstallments, remainingAfter, type LoanTerms } from "../shared/loans";

const immo: LoanTerms = {
  principalCents: 200_000_00,
  annualRateMilli: 3450, // 3,45 %
  durationMonths: 240,
  startMonth: "2024-01",
  insuranceCents: 30_00,
};

describe("prêts", () => {
  it("computes the constant monthly payment", () => {
    // 200 000 € à 3,45 % sur 20 ans : 1 154,79 € par mois (hors assurance).
    expect(monthlyPaymentCents(immo)).toBe(1154_79);
    expect(monthlyPaymentCents({ ...immo, annualRateMilli: 0 })).toBe(833_33);
  });

  it("amortizes the capital down to zero", () => {
    expect(remainingAfter(immo, 0)).toBe(200_000_00);
    expect(remainingAfter(immo, 240)).toBe(0);
    // À mi-parcours il reste plus de la moitié : on rembourse surtout des intérêts au début.
    expect(remainingAfter(immo, 120)).toBeGreaterThan(100_000_00);
    // Première échéance : 575 € d'intérêts, le reste rembourse du capital.
    expect(remainingAfter(immo, 1)).toBe(200_000_00 - (1154_79 - 575_00));
    expect(remainingAfter({ ...immo, annualRateMilli: 0 }, 60)).toBe(150_000_00);
  });

  it("counts installments paid by month, the current month included", () => {
    expect(paidInstallments(immo, "2023-12")).toBe(0);
    expect(paidInstallments(immo, "2024-01")).toBe(1);
    expect(paidInstallments(immo, "2026-12")).toBe(36);
    expect(paidInstallments(immo, "2050-01")).toBe(240);
  });

  it("summarizes the loan for a month", () => {
    const s = loanSummary(immo, "2026-12");
    expect(s).toMatchObject({ monthlyPaymentCents: 1154_79, monthlyTotalCents: 1184_79, paidCount: 36, remainingCount: 204, endMonth: "2043-12" });
    expect(s.remainingCents).toBe(remainingAfter(immo, 36));
    expect(s.totalInterestCents).toBe(1154_79 * 240 - 200_000_00);
  });
});
