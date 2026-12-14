import { describe, expect, it } from "vitest";
import { amountCents, formatPct, isValidIsin, parseMicros, portfolioSummary, type Position } from "../shared/portfolio";

const pos = (p: Partial<Position>): Position => ({
  id: crypto.randomUUID(),
  accountId: "a",
  name: "Ligne",
  isin: null,
  symbol: "CW8.PA",
  quantityMicros: 10_000_000,
  unitCostMicros: 400_000_000,
  acquiredOn: null,
  priceSource: "auto",
  priceMicros: 500_000_000,
  previousCloseMicros: 490_000_000,
  priceAt: null,
  currency: "EUR",
  ...p,
});

describe("portefeuille", () => {
  it("parses French decimals into millionths", () => {
    expect(parseMicros("12")).toBe(12_000_000);
    expect(parseMicros("1 234,5678")).toBe(1_234_567_800);
    expect(parseMicros("0.5")).toBe(500_000);
    expect(parseMicros("33,52 €")).toBe(33_520_000);
    expect(parseMicros("1,2345678")).toBeNull();
    expect(parseMicros("-3")).toBeNull();
    expect(parseMicros("")).toBeNull();
  });

  it("computes amounts without overflowing on large lines", () => {
    expect(amountCents(42_000_000, 687_930_000)).toBe(28_893_06);
    expect(amountCents(1_000_000_000_000, 687_930_000)).toBe(687_930_000_00);
  });

  it("summarizes gains, day change, weights and performance", () => {
    const s = portfolioSummary({
      positions: [pos({}), pos({ symbol: null, priceSource: "manual", priceMicros: 100_000_000, previousCloseMicros: null, unitCostMicros: 120_000_000 })],
      cashCents: 1000_00,
      contributionsCents: 7000_00,
    });
    expect(s.positionsCents).toBe(6000_00);
    expect(s.totalCents).toBe(7000_00);
    expect(s.costCents).toBe(5200_00);
    expect(s.gainCents).toBe(800_00);
    expect(s.dayChangeCents).toBe(100_00); // seule la ligne cotée a une clôture de la veille
    expect(s.dayChangePct).toBeCloseTo(100 / 4900);
    expect(s.lines.map((l) => l.valueCents)).toEqual([5000_00, 1000_00]);
    expect(s.lines[0].weight).toBeCloseTo(5 / 7);
    expect(s.lines[1].gainPct).toBeCloseTo(-1 / 6);
    expect(s.performanceCents).toBe(0);
  });

  it("values a line at cost until its price is known", () => {
    const s = portfolioSummary({ positions: [pos({ priceMicros: null })], cashCents: 0, contributionsCents: null });
    expect(s.totalCents).toBe(4000_00);
    expect(s.lines[0]).toMatchObject({ priceKnown: false, gainCents: 0, dayChangeCents: null });
    expect(s.performanceCents).toBeNull();
  });

  it("checks ISIN codes", () => {
    expect(isValidIsin("FR0011871128")).toBe(true);
    expect(isValidIsin("LU1681043599")).toBe(true);
    expect(isValidIsin("FR0000120073")).toBe(true);
    expect(isValidIsin("FR0011871129")).toBe(false);
    expect(isValidIsin("CW8")).toBe(false);
  });

  it("formats percentages the French way", () => {
    expect(formatPct(0.3627).replace(/\s/g, " ")).toBe("+36,27 %");
    expect(formatPct(-0.05).replace(/\s/g, " ")).toBe("-5,00 %");
    expect(formatPct(null)).toBe("–");
  });
});
