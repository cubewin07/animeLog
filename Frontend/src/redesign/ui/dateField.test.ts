import { describe, expect, it } from "vitest";
import { buildMonthGrid, formatDisplayDate, parseIsoDate } from "./DateField";

describe("parseIsoDate & formatDisplayDate", () => {
  it("parses valid YYYY-MM-DD dates and rejects invalid calendar dates", () => {
    expect(parseIsoDate("2026-12-12")).toEqual({ year: 2026, month: 11, day: 12 });
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("not-a-date")).toBeNull();
  });

  it("formats ISO dates into human-readable labels", () => {
    expect(formatDisplayDate("2026-08-05")).toBe("5 Aug 2026");
    expect(formatDisplayDate("2026-12-12")).toBe("12 Dec 2026");
  });
});

describe("buildMonthGrid", () => {
  it("always returns 42 Monday-first cells containing all days of the month", () => {
    const grid = buildMonthGrid(2026, 11); // December 2026 (starts Tuesday)
    expect(grid).toHaveLength(42);
    expect(grid[0].iso).toBe("2026-11-30");
    expect(grid[0].inMonth).toBe(false);
    expect(grid[1].iso).toBe("2026-12-01");
    expect(grid[1].inMonth).toBe(true);
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });
});
