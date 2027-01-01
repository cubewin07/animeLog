import { describe, expect, it } from "vitest";
import type { JournalEntry } from "../api/types";
import {
  buildJournalParams,
  formatJournalDate,
  formatJournalDay,
  groupEntriesByMonth,
  journalRowMeta,
  parseJournalParams,
} from "./journal";

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: "lesson-1",
    kind: "lesson",
    text: "You have no enemies.",
    date: "2026-08-25",
    rating: 10,
    series: {
      id: 1,
      title: "Vinland Saga",
      japanese_title: null,
      cover_url: null,
    },
    release: { type: "season", id: 10, title: "Season 1" },
    episode_number: null,
    moment: null,
    character: null,
    ...overrides,
  };
}

describe("journal URL helpers", () => {
  it("parses kind, q, and read from URLSearchParams with safe defaults", () => {
    expect(parseJournalParams(new URLSearchParams())).toEqual({
      kind: "all",
      q: "",
      read: null,
    });
    expect(
      parseJournalParams(new URLSearchParams("kind=bogus&q=himmel&read=")),
    ).toEqual({
      kind: "all",
      q: "himmel",
      read: null,
    });
    expect(
      parseJournalParams(
        new URLSearchParams("kind=LESSON&q=time&read=lesson-1"),
      ),
    ).toEqual({
      kind: "lesson",
      q: "time",
      read: "lesson-1",
    });
  });

  it("builds URLSearchParams omitting default/empty values", () => {
    const p1 = buildJournalParams({
      kind: "moment",
      q: "  flowers  ",
      read: "moment-4",
    });
    expect(p1.toString()).toBe("kind=moment&q=flowers&read=moment-4");

    const p2 = buildJournalParams({ kind: "all", read: null }, p1);
    expect(p2.toString()).toBe("q=flowers");

    const p3 = buildJournalParams({ q: "   " }, p2);
    expect(p3.toString()).toBe("");
  });
});

describe("groupEntriesByMonth", () => {
  it("groups entries by YYYY-MM month and handles undated entries", () => {
    const entries: JournalEntry[] = [
      makeEntry({ id: "a", date: "2026-12-10" }),
      makeEntry({ id: "b", date: "2026-12-01" }),
      makeEntry({ id: "c", date: "2026-08-25" }),
      makeEntry({ id: "d", date: null }),
    ];

    const groups = groupEntriesByMonth(entries);
    expect(
      groups.map((g) => [g.key, g.label, g.entries.map((e) => e.id)]),
    ).toEqual([
      ["2026-12", "December 2026", ["a", "b"]],
      ["2026-08", "August 2026", ["c"]],
      ["undated", "Undated", ["d"]],
    ]);
  });
});

describe("formatJournalDate and journalRowMeta", () => {
  it("formats dates and metadata cleanly", () => {
    expect(formatJournalDate("2026-08-25")).toBe("25 August 2026");
    expect(formatJournalDate(null)).toBe("");

    expect(journalRowMeta(makeEntry())).toBe(
      "Vinland Saga · Season 1 · 10/10 · 25 August 2026",
    );
    expect(
      journalRowMeta(
        makeEntry({
          kind: "episode",
          episode_number: 14,
          rating: null,
          date: "2026-03-02",
          series: {
            id: 2,
            title: "Frieren",
            japanese_title: null,
            cover_url: null,
          },
          release: null,
        }),
      ),
    ).toBe("Frieren · Episode 14 · 2 March 2026");
  });

  it("drops the year under a month heading", () => {
    expect(formatJournalDay("2026-08-25")).toBe("25 Aug");
    expect(formatJournalDay(null)).toBe("");
    expect(journalRowMeta(makeEntry(), { withinMonth: true })).toBe(
      "Vinland Saga · Season 1 · 10/10 · 25 Aug",
    );
  });
});
