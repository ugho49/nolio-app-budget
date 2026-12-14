import { describe, expect, it } from "vitest";
import { niceTicks, shiftDate, spanMonths, windowSeries } from "../shared/history";

describe("balance history chart", () => {
  const pts = [
    { date: "2026-01-10", cents: 1000 },
    { date: "2026-06-01", cents: 3000 },
    { date: "2026-11-20", cents: 2000 },
  ];

  it("shifts dates by months, clamping the day", () => {
    expect(shiftDate("2026-03-31", -1)).toBe("2026-02-28");
    expect(shiftDate("2026-12-14", -12)).toBe("2025-12-14");
  });

  it("shows everything from the first balance up to today", () => {
    expect(windowSeries(pts, null, "2026-12-14")).toEqual([...pts, { date: "2026-12-14", cents: 2000 }]);
  });

  it("starts a window with the balance known at its start", () => {
    expect(windowSeries(pts, 3, "2026-12-14")).toEqual([
      { date: "2026-09-14", cents: 3000 },
      { date: "2026-11-20", cents: 2000 },
      { date: "2026-12-14", cents: 2000 },
    ]);
  });

  it("never draws before the first balance (unknown, not 0)", () => {
    expect(windowSeries([{ date: "2026-12-01", cents: 500 }], 12, "2026-12-14")).toEqual([
      { date: "2026-12-01", cents: 500 },
      { date: "2026-12-14", cents: 500 },
    ]);
    expect(windowSeries([], null, "2026-12-14")).toEqual([]);
  });

  it("keeps a single balance entered today as one point", () => {
    expect(windowSeries([{ date: "2026-12-14", cents: 500 }], null, "2026-12-14")).toEqual([{ date: "2026-12-14", cents: 500 }]);
  });

  it("counts the months covered", () => {
    expect(spanMonths(pts, "2026-12-14")).toBe(12);
    expect(spanMonths([{ date: "2026-12-14", cents: 1 }], "2026-12-14")).toBe(0);
  });

  it("picks round ticks around the values", () => {
    expect(niceTicks(123_400, 187_000)).toEqual([100_000, 125_000, 150_000, 175_000, 200_000]);
    const flat = niceTicks(50_000, 50_000);
    expect(flat[0]).toBeLessThan(50_000);
    expect(flat.at(-1)).toBeGreaterThan(50_000);
  });
});
