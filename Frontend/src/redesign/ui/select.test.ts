import { describe, expect, it } from "vitest";
import {
  filterSelectOptions,
  nextEnabledIndex,
  type SelectOption,
} from "./Select";

const OPTIONS: SelectOption[] = [
  { value: "rank", label: "My rank", description: "All-time order" },
  { value: "score", label: "Score", description: "Highest rated first" },
  { value: "recent", label: "Last watched", keywords: "activity date", disabled: true },
  { value: "az", label: "A–Z", description: "Alphabetical" },
];

describe("filterSelectOptions", () => {
  it("returns all options when query is blank", () => {
    expect(filterSelectOptions(OPTIONS, "   ")).toHaveLength(4);
  });

  it("matches by label, description, or keywords case-insensitively", () => {
    expect(filterSelectOptions(OPTIONS, "rank").map((o) => o.value)).toEqual(["rank"]);
    expect(filterSelectOptions(OPTIONS, "highest").map((o) => o.value)).toEqual(["score"]);
    expect(filterSelectOptions(OPTIONS, "ACTIVITY").map((o) => o.value)).toEqual(["recent"]);
    expect(filterSelectOptions(OPTIONS, "nomatch")).toEqual([]);
  });
});

describe("nextEnabledIndex", () => {
  it("skips disabled options and wraps around in both directions", () => {
    expect(nextEnabledIndex(OPTIONS, 1, 1)).toBe(3);
    expect(nextEnabledIndex(OPTIONS, 3, 1)).toBe(0);
    expect(nextEnabledIndex(OPTIONS, 3, -1)).toBe(1);
    expect(nextEnabledIndex(OPTIONS, 0, -1)).toBe(3);
  });

  it("returns -1 for empty or all-disabled lists", () => {
    expect(nextEnabledIndex([], 0, 1)).toBe(-1);
    expect(nextEnabledIndex([{ value: "a", label: "A", disabled: true }], 0, 1)).toBe(-1);
  });
});
