import type { JournalEntry, JournalEntryKind } from "../api/types";

export type JournalFilterKind = "all" | JournalEntryKind;

export const JOURNAL_FILTERS: readonly {
  key: JournalFilterKind;
  label: string;
}[] = [
  { key: "all", label: "All" },
  { key: "episode", label: "Episode thoughts" },
  { key: "lesson", label: "Lessons" },
  { key: "moment", label: "Why a moment matters" },
  { key: "character", label: "Characters" },
  { key: "rewatch", label: "Rewatches" },
];

const VALID_KINDS = new Set<string>(JOURNAL_FILTERS.map((f) => f.key));

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export interface JournalUrlState {
  kind: JournalFilterKind;
  q: string;
  read: string | null;
}

/** Parses `?kind=&q=&read=` from the Journal URL into validated filter state. */
export function parseJournalParams(params: URLSearchParams): JournalUrlState {
  const rawKind = (params.get("kind") ?? "").trim().toLowerCase();
  const kind: JournalFilterKind = VALID_KINDS.has(rawKind)
    ? (rawKind as JournalFilterKind)
    : "all";
  const q = params.get("q") ?? "";
  const rawRead = params.get("read")?.trim() ?? "";
  return {
    kind,
    q,
    read: rawRead || null,
  };
}

/** Builds clean URLSearchParams for `/journal`, omitting default/empty values. */
export function buildJournalParams(
  next: Partial<JournalUrlState>,
  base?: URLSearchParams,
): URLSearchParams {
  const current = base
    ? parseJournalParams(base)
    : { kind: "all" as JournalFilterKind, q: "", read: null };
  const merged: JournalUrlState = {
    kind: next.kind ?? current.kind,
    q: next.q !== undefined ? next.q : current.q,
    read: next.read !== undefined ? next.read : current.read,
  };

  const out = new URLSearchParams();
  if (merged.kind !== "all") out.set("kind", merged.kind);
  if (merged.q.trim()) out.set("q", merged.q.trim());
  if (merged.read) out.set("read", merged.read);
  return out;
}

export interface JournalMonthGroup {
  key: string;
  label: string;
  entries: JournalEntry[];
}

function monthKeyAndLabel(isoDate: string | null): {
  key: string;
  label: string;
} {
  if (!isoDate) return { key: "undated", label: "Undated" };
  const match = /^(\d{4})-(\d{2})/.exec(isoDate.trim());
  if (!match) return { key: "undated", label: "Undated" };
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthName = FULL_MONTHS[monthIdx];
  if (!monthName) return { key: "undated", label: "Undated" };
  return { key: `${year}-${match[2]}`, label: `${monthName} ${year}` };
}

/** Groups sorted journal entries by `YYYY-MM` month, preserving incoming order. */
export function groupEntriesByMonth(
  entries: readonly JournalEntry[],
): JournalMonthGroup[] {
  const groups: JournalMonthGroup[] = [];
  const byKey = new Map<string, JournalMonthGroup>();

  for (const entry of entries) {
    const { key, label } = monthKeyAndLabel(entry.date);
    let group = byKey.get(key);
    if (!group) {
      group = { key, label, entries: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.entries.push(entry);
  }

  return groups;
}

/** Formats `YYYY-MM-DD` as `"25 August 2026"`, or empty string when null/invalid. */
export function formatJournalDate(isoDate: string | null): string {
  if (!isoDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return "";
  const year = match[1];
  const month = FULL_MONTHS[Number(match[2]) - 1];
  const day = Number(match[3]);
  if (!month || day < 1 || day > 31) return "";
  return `${day} ${month} ${year}`;
}

/** `"25 Aug"`: the day inside a month the timeline already names. Empty when null/invalid. */
export function formatJournalDay(isoDate: string | null): string {
  const full = formatJournalDate(isoDate);
  if (!full) return "";
  const [day, month] = full.split(" ");
  return `${day} ${month.slice(0, 3)}`;
}

/**
 * Formats the secondary metadata line for a journal row or read-mode footer.
 * `withinMonth`: the row sits under its month's heading, so the date drops the year.
 */
export function journalRowMeta(
  entry: JournalEntry,
  { withinMonth = false }: { withinMonth?: boolean } = {},
): string {
  const parts: string[] = [entry.series.title];
  if (entry.release?.title) parts.push(entry.release.title);
  if (entry.episode_number != null)
    parts.push(`Episode ${entry.episode_number}`);
  if (entry.rating != null) parts.push(`${entry.rating}/10`);
  const formattedDate = withinMonth
    ? formatJournalDay(entry.date)
    : formatJournalDate(entry.date);
  if (formattedDate) parts.push(formattedDate);
  return parts.join(" · ");
}
