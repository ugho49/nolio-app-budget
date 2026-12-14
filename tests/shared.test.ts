import { describe, expect, it } from "vitest";
import { parseAmountToCents, formatCents } from "../shared/money";
import { parseKeepNote } from "../shared/keep-import";
import { currentMonth, daysInMonth, effectiveDay, fullDateLabel, monthsBetween, nextOccurrence, occursIn, shiftMonth } from "../shared/month";
import { guessCategory } from "../shared/categories";
import { netWorthHistory } from "../shared/networth";
import { balanceKnown, groupOf } from "../shared/accounts";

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
  it("groups thousands with a visible no-break space, never U+202F", () => {
    expect(formatCents(12542600, { round: true })).toBe("125\u00a0426\u00a0€");
    expect(formatCents(-11860847)).not.toMatch(/\u202f/);
  });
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
      { dayOfMonth: 15, label: "Orange", amountCents: 2900, category: "telephonie", done: false },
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
    expect(guessCategory("Péages")).toBe("transport");
    expect(guessCategory("Sosh Fibre")).toBe("internet");
    expect(guessCategory("Livebox")).toBe("internet");
    expect(guessCategory("Sosh Portable")).toBe("telephonie");
    expect(guessCategory("Orange")).toBe("telephonie");
    expect(guessCategory("Truc")).toBe("autre");
    expect(guessCategory("Basic Fit")).toBe("sport");
    expect(guessCategory("Club de padel")).toBe("sport");
    expect(guessCategory("Prêt immo")).toBe("logement");
    expect(guessCategory("Charges copro")).toBe("charges");
    expect(guessCategory("Syndic Foncia")).toBe("charges");
    expect(guessCategory("Loyer")).toBe("logement");
    expect(guessCategory("Prêt auto")).toBe("credit");
    expect(guessCategory("Chat GPT")).toBe("abonnements");
    expect(guessCategory("Croquettes chat")).toBe("animaux");
    expect(guessCategory("Crèche")).toBe("enfants");
    expect(guessCategory("Deliveroo")).toBe("restaurants");
    expect(guessCategory("Carte Gold")).toBe("frais_bancaires");
    expect(guessCategory("Cotisation carte Gold")).toBe("frais_bancaires");
    expect(guessCategory("Virement compte commun")).toBe("virement");
    expect(guessCategory("Revolut")).toBe("virement");
    expect(guessCategory("Crédit Mutuel")).toBe("virement");
    expect(guessCategory("PayPal")).toBe("autre");
    expect(guessCategory("Epargne Lucas")).toBe("epargne");
  });
});

describe("net worth history", () => {
  const acc = (id: string, kind: "checking" | "loan", archivedOn: string | null = null) => ({ id, kind, archivedOn });

  it("carries the last known balance forward and subtracts loans", () => {
    const h = netWorthHistory(
      [
        { accountId: "a", date: "2026-01-01", balanceCents: 1000 },
        { accountId: "l", date: "2026-01-01", balanceCents: 400 },
        { accountId: "a", date: "2026-02-01", balanceCents: 1500 },
      ],
      [acc("a", "checking"), acc("l", "loan")],
    );
    expect(h).toEqual([
      { date: "2026-01-01", totalCents: 600 },
      { date: "2026-02-01", totalCents: 1100 },
    ]);
  });

  it("never counts an account before its first balance (unknown is not 0)", () => {
    const h = netWorthHistory(
      [
        { accountId: "a", date: "2026-01-01", balanceCents: 1000 },
        { accountId: "b", date: "2026-03-01", balanceCents: 500 },
      ],
      [acc("a", "checking"), acc("b", "checking"), acc("never", "checking")],
    );
    expect(h).toEqual([
      { date: "2026-01-01", totalCents: 1000 },
      { date: "2026-03-01", totalCents: 1500 },
    ]);
  });

  it("keeps archived accounts in the past and drops them on archive day", () => {
    const h = netWorthHistory(
      [
        { accountId: "a", date: "2026-01-01", balanceCents: 1000 },
        { accountId: "old", date: "2026-01-01", balanceCents: 300 },
        { accountId: "old", date: "2026-04-01", balanceCents: 999 },
      ],
      [acc("a", "checking"), acc("old", "checking", "2026-03-01"), acc("ghost", "checking", "2025-12-01")],
    );
    expect(h).toEqual([
      { date: "2026-01-01", totalCents: 1300 },
      { date: "2026-03-01", totalCents: 1000 },
    ]);
  });
});

describe("recurrence", () => {
  it("counts months between", () => {
    expect(monthsBetween("2026-11", "2027-02")).toBe(3);
    expect(monthsBetween("2027-02", "2026-11")).toBe(-3);
  });
  it("monthly occurs from the start month on", () => {
    const s = { intervalMonths: 1, startMonth: "2027-01" };
    expect(occursIn(s, "2026-12")).toBe(false);
    expect(occursIn(s, "2027-01")).toBe(true);
    expect(occursIn(s, "2027-08")).toBe(true);
  });
  it("quarterly occurs every 3 months across years", () => {
    const s = { intervalMonths: 3, startMonth: "2026-11" };
    expect(["2026-11", "2026-12", "2027-01", "2027-02", "2027-05"].map((m) => occursIn(s, m))).toEqual([
      true,
      false,
      false,
      true,
      true,
    ]);
  });
  it("yearly occurs once a year", () => {
    const s = { intervalMonths: 12, startMonth: "2027-03" };
    expect(occursIn(s, "2028-03")).toBe(true);
    expect(occursIn(s, "2027-09")).toBe(false);
  });
  it("finds the next occurrence", () => {
    const s = { intervalMonths: 6, startMonth: "2026-04" };
    expect(nextOccurrence(s, "2026-12")).toBe("2027-04");
    expect(nextOccurrence(s, "2026-10")).toBe("2026-10");
    expect(nextOccurrence({ intervalMonths: 3, startMonth: "2027-02" }, "2026-12")).toBe("2027-02");
  });
  it("resolves the effective day", () => {
    expect(effectiveDay({ dayOfMonth: null, lastDay: true }, "2027-02")).toBe(28);
    expect(effectiveDay({ dayOfMonth: null, lastDay: true }, "2026-12")).toBe(31);
    expect(effectiveDay({ dayOfMonth: 30, lastDay: false }, "2027-02")).toBe(28);
    expect(effectiveDay({ dayOfMonth: 15, lastDay: false }, "2027-02")).toBe(15);
    expect(effectiveDay({ dayOfMonth: null, lastDay: false }, "2027-02")).toBeNull();
  });
});

describe("full date label", () => {
  it("names the weekday and month", () => expect(fullDateLabel("2026-12", 21, "2026-12")).toBe("lundi 21 décembre"));
  it("adds the year when it differs", () => expect(fullDateLabel("2027-01", 4, "2026-12")).toBe("lundi 4 janvier 2027"));
});

describe("account kinds", () => {
  it("counts a joint account as cash", () => expect(groupOf("joint")).toBe("cash"));
});

describe("balanceKnown", () => {
  it("treats a balance never entered as unknown, not as 0 €", () => {
    expect(balanceKnown({ balanceUpdatedAt: null })).toBe(false);
    expect(balanceKnown({ balanceUpdatedAt: "2026-12-14T10:00:00.000Z" })).toBe(true);
  });
});
