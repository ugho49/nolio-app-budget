import { describe, expect, it } from "vitest";
import { parseAmountToCents, formatCents } from "../shared/money";
import { parseKeepNote } from "../shared/keep-import";
import { currentMonth, daysInMonth, shiftMonth } from "../shared/month";
import { guessCategory } from "../shared/categories";
import { netWorthHistory } from "../shared/networth";

describe("money", () => {
  it.each([
    ["29", 2900],
    ["29,99", 2999],
    ["1 200,50 €", 120050],
    ["29.9€", 2990],
    ["-12", -1200],
    ["abc", null],
    ["12,345", null],
  ])("parse %s", (input, expected) => expect(parseAmountToCents(input)).toBe(expected));

  it("formats in French", () => expect(formatCents(120050).replace(/\s/g, " ")).toBe("1 200,50 €"));
});

describe("month", () => {
  it("shifts across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("counts days", () => expect(daysInMonth("2028-02")).toBe(29));
  it.each([
    ["2027-02", 28],
    ["2026-11", 30],
    ["2026-12", 31],
  ] as const)("counts days in %s", (m, n) => expect(daysInMonth(m)).toBe(n));
  it("uses the Paris time zone", () =>
    expect(currentMonth("Europe/Paris", new Date("2026-12-31T23:30:00Z"))).toBe("2027-01"));
});

describe("keep import", () => {
  it("parses the user's note format", () => {
    const { lines, rejected } = parseKeepNote(
      ["☐ 15 - Orange - 29€", "☑ 05 - Loyer - 850,00 €", "xx - Amazon Kdo - 100€", "[x] 1 - Netflix - 13,49", "Courses ?", ""].join("\n"),
    );
    expect(lines).toEqual([
      { dayOfMonth: 15, label: "Orange", amountCents: 2900, category: "abonnements", done: false },
      { dayOfMonth: 5, label: "Loyer", amountCents: 85000, category: "logement", done: true },
      { dayOfMonth: null, label: "Amazon Kdo", amountCents: 10000, category: "shopping", done: false },
      { dayOfMonth: 1, label: "Netflix", amountCents: 1349, category: "abonnements", done: true },
    ]);
    expect(rejected).toEqual(["Courses ?"]);
  });
  it("keeps dashes inside labels", () => {
    expect(parseKeepNote("10 - Prêt immo - CM - 1 234,56€").lines[0]).toMatchObject({
      label: "Prêt immo - CM",
      amountCents: 123456,
    });
  });
});

describe("categories", () => {
  it("guesses", () => {
    expect(guessCategory("EDF")).toBe("energie");
    expect(guessCategory("MAAF auto")).toBe("assurance");
    expect(guessCategory("Truc")).toBe("autre");
  });
});

describe("net worth history", () => {
  it("carries the last known balance forward and subtracts loans", () => {
    const kinds = new Map([
      ["a", "checking" as const],
      ["l", "loan" as const],
    ]);
    const h = netWorthHistory(
      [
        { accountId: "a", date: "2026-01-01", balanceCents: 1000 },
        { accountId: "l", date: "2026-01-01", balanceCents: 400 },
        { accountId: "a", date: "2026-02-01", balanceCents: 1500 },
      ],
      kinds,
    );
    expect(h).toEqual([
      { date: "2026-01-01", totalCents: 600 },
      { date: "2026-02-01", totalCents: 1100 },
    ]);
  });
});
