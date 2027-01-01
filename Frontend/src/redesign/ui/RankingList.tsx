import { GeneratedPortrait } from "./GeneratedPortrait";
import type { CSSProperties, ReactNode } from "react";
import type { RankTarget, TargetKey } from "../api/types";
import { ordinal } from "./format";
import { GeneratedCover } from "./GeneratedCover";
import { ArrowDownIcon, ArrowUpIcon, CloseIcon } from "./icons";
import { moveInto } from "./reorder";
import type { RankDrag } from "./useRankDrag";
import "./ranking.css";
import { SLOT, sized, useLazyBackground } from "./images";
import { tidyMeta } from "./metaText";

export interface RankingEntry {
  rank: number;
  target: RankTarget;
}

interface RankingListProps {
  entries: RankingEntry[];
  /** Big portraits for a character top three (DESIGN §3). */
  variant?: "default" | "characters";
  /** Makes every row a draggable card (whole row, mouse, finger, pen and keyboard). */
  drag?: RankDrag;
  onMove: (target: RankTarget, step: -1 | 1) => void;
  /** The × on each row: takes the item off the ranking, or off the list in your own lists. */
  onRemove?: (target: RankTarget) => void;
  /** What the × takes it off, for its label: "the ranking" (default) or "this list". */
  removeFrom?: string;
  /** The row that just landed (its key): it flashes once so you see where it went. */
  landed?: string | null;
  /** Extra line under the title, e.g. why a character matters. */
  detail?: (target: RankTarget) => ReactNode;
  busy?: boolean;
  /** True when this is a genre, show or list view of the all-time order. */
  isSlice?: boolean;
  /** With nothing ranked, the list is a drop zone that says this. */
  empty?: ReactNode;
}

export const keyOf = (target: TargetKey) => `${target.type}-${target.id}`;

export function Thumb({
  target,
  large,
}: {
  target: RankTarget;
  large: boolean;
}) {
  const [ref, style] = useLazyBackground<HTMLSpanElement>(
    sized(target.image_url, SLOT.thumb),
  );
  const shape =
    target.type === "character" || target.moment_kind === "CHARACTER"
      ? "is-portrait"
      : target.type === "moment"
        ? "is-frame"
        : "is-cover";
  const className = `rank-thumb ${shape}${large ? " is-large" : ""}`;
  if (!target.image_url) {
    if (shape === "is-cover") {
      return (
        <GeneratedCover
          title={target.title}
          slot="compact"
          className={className}
          decorative
        />
      );
    }
    if (target.type === "character") {
      return (
        <GeneratedPortrait
          name={target.title}
          showTitle={target.subtitle}
          className={className}
          decorative
        />
      );
    }
    return <span className={`${className} hold`} aria-hidden="true" />;
  }
  return (
    <span
      ref={ref}
      className={`${className} im`}
      style={style}
      aria-hidden="true"
    />
  );
}

/** Ranking rows (DESIGN §6): numeral · picture · title · ↑/↓ (and × in your lists). The whole row drags. */
export function RankingList({
  entries,
  variant = "default",
  drag,
  onMove,
  onRemove,
  removeFrom = "the ranking",
  landed = null,
  detail,
  busy = false,
  isSlice = false,
  empty,
}: RankingListProps) {
  const active = drag?.state ?? null;
  const placeholder = drag?.placeholder ?? null;
  // A card from the shelf pushes every row below the gap down: keep room for it under the list.
  // While a card hovers over a gap, every numeral shows the place it would end up in.
  const keys = entries.map((entry) => keyOf(entry.target));
  const order =
    active && !active.overShelf
      ? active.source.from === "list"
        ? moveInto(keys, active.key, active.gap, (a, b) => a === b)
        : [...keys.slice(0, active.gap), active.key, ...keys.slice(active.gap)]
      : keys;
  const listStyle: CSSProperties | undefined =
    active && placeholder && active.source.from === "shelf"
      ? { paddingBottom: placeholder.height }
      : undefined;

  return (
    <ol
      ref={drag?.listRef}
      className={`ranking${variant === "characters" ? " is-characters" : ""}${active ? " is-dragging" : ""}${entries.length === 0 && empty ? " is-empty" : ""}`}
      aria-busy={busy}
      style={listStyle}
    >
      {entries.length === 0 && empty && (
        <li className="rank-empty">{active ? null : empty}</li>
      )}
      {entries.map((entry, index) => {
        const key = keyOf(entry.target);
        const position = order.indexOf(key) + 1;
        const large = variant === "characters" && index < 3;
        const dragged = active?.key === key;
        const shift = drag?.shiftOf(key) ?? 0;
        return (
          <li
            key={key}
            {...drag?.cardProps(key, entry.target, { from: "list", index })}
            className={`rank-row${dragged ? (active?.keyboard ? " is-held" : " is-dragging") : ""}${large ? " is-top" : ""}${landed === key && !active ? " is-landed" : ""}`}
            style={
              shift ? ({ "--shift": `${shift}px` } as CSSProperties) : undefined
            }
          >
            <span
              className={`rank-numeral num${position === 1 ? " is-first" : ""}`}
              aria-label={`Number ${position}`}
            >
              {position}
            </span>
            <Thumb target={entry.target} large={large} />
            <span className="rank-text">
              <b>{entry.target.title}</b>
              <small>
                {tidyMeta(
                  [
                    entry.target.subtitle,
                    isSlice && entry.rank !== position
                      ? `${ordinal(entry.rank)} all-time`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · "),
                )}
              </small>
              {detail?.(entry.target)}
            </span>
            <span className="rank-moves">
              <button
                type="button"
                aria-label={`Move ${entry.target.title} up`}
                disabled={busy || index === 0}
                onClick={() => onMove(entry.target, -1)}
              >
                <ArrowUpIcon />
              </button>
              <button
                type="button"
                aria-label={`Move ${entry.target.title} down`}
                disabled={busy || index === entries.length - 1}
                onClick={() => onMove(entry.target, 1)}
              >
                <ArrowDownIcon />
              </button>
              {onRemove && (
                <button
                  type="button"
                  aria-label={`Take ${entry.target.title} off ${removeFrom}`}
                  title={`Take off ${removeFrom}`}
                  disabled={busy}
                  onClick={() => onRemove(entry.target)}
                >
                  <CloseIcon />
                </button>
              )}
            </span>
          </li>
        );
      })}
      {/* The gap the card will land in. A ranked row moved from the keyboard is its own marker. */}
      {placeholder &&
        active &&
        (!active.keyboard || active.source.from === "shelf") && (
          <li
            className="rank-gap"
            aria-hidden="true"
            style={{ top: placeholder.top, height: placeholder.height }}
          >
            <span className="rank-gap-place num">#{placeholder.place}</span>
          </li>
        )}
    </ol>
  );
}
