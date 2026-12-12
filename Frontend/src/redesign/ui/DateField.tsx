import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import "./dateField.css";

const MONTHS = [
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
] as const;

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

/** Parse a strict YYYY-MM-DD string into year, 0-indexed month, and day. */
export function parseIsoDate(
  iso: string,
): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const check = new Date(year, month, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Human-readable date label, e.g. "12 Dec 2026". */
export function formatDisplayDate(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return `${parsed.day} ${MONTHS_SHORT[parsed.month]} ${parsed.year}`;
}

/** Build a 42-cell (6-week, Monday-first) calendar grid for the given year & 0-indexed month. */
export function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const first = new Date(year, month, 1);
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (first.getDay() + 6) % 7;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(year, month, 1 - startOffset + i);
    cells.push({
      iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
      day: d.getDate(),
      inMonth: d.getMonth() === month && d.getFullYear() === year,
    });
  }
  return cells;
}

function todayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function CalendarIcon() {
  return (
    <svg
      className="cdate-icon"
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="3.5"
        width="12"
        height="10.5"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M2 6.5h12M5.5 2v2.5M10.5 2v2.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface DateFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  className?: string;
}

/** Custom paper-and-ink date field with an interactive month calendar, Today shortcut, and Clear button. */
export function DateField({
  id,
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  "aria-invalid": ariaInvalid,
  className,
}: DateFieldProps) {
  const autoId = useId();
  const controlId = id ?? `cdate-${autoId}`;
  const today = useMemo(() => todayIso(), []);
  const parsed = useMemo(() => parseIsoDate(value), [value]);

  const [open, setOpen] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    dropUp: boolean;
  } | null>(null);
  const [view, setView] = useState<{ year: number; month: number }>(() => {
    const initial = parseIsoDate(value) ?? parseIsoDate(today)!;
    return { year: initial.year, month: initial.month };
  });

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPopoverStyle(null);
      return;
    }
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const popoverHeight = 330;
      const popoverWidth = 280;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const dropUp = spaceBelow < popoverHeight && spaceAbove > spaceBelow;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - popoverWidth - 8));
      setPopoverStyle(
        dropUp
          ? { bottom: window.innerHeight - rect.top + 4, left, dropUp: true }
          : { top: rect.bottom + 4, left, dropUp: false },
      );
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const base = parseIsoDate(value) ?? parseIsoDate(today)!;
    setView({ year: base.year, month: base.month });
  }, [open, value, today]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const cells = useMemo(
    () => buildMonthGrid(view.year, view.month),
    [view.year, view.month],
  );

  const shiftMonth = (delta: number) => {
    setView((cur) => {
      const next = new Date(cur.year, cur.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const pick = (iso: string) => {
    onChange(iso);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className={`cdate${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}
    >
      <div className="cdate-control">
        <button
          ref={triggerRef}
          id={controlId}
          type="button"
          className="cdate-trigger"
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-invalid={ariaInvalid}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span className={parsed ? "cdate-value num" : "cdate-value is-placeholder"}>
            {parsed ? formatDisplayDate(value) : placeholder}
          </span>
          <CalendarIcon />
        </button>
        {value && !disabled && (
          <button
            type="button"
            className="cdate-clear"
            aria-label="Clear date"
            onClick={() => {
              onChange("");
              triggerRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>

      {open && popoverStyle && (
        <div
          className={popoverStyle.dropUp ? "cdate-popover is-up" : "cdate-popover"}
          style={{
            top: popoverStyle.top,
            bottom: popoverStyle.bottom,
            left: popoverStyle.left,
          }}
          role="dialog"
          aria-label="Choose a date"
        >
          <div className="cdate-head">
            <div className="cdate-nav-group">
              <button
                type="button"
                className="cdate-nav"
                aria-label="Previous year"
                title="Previous year"
                onClick={() => shiftMonth(-12)}
              >
                «
              </button>
              <button
                type="button"
                className="cdate-nav"
                aria-label="Previous month"
                title="Previous month"
                onClick={() => shiftMonth(-1)}
              >
                ‹
              </button>
            </div>
            <span className="cdate-month num">
              {MONTHS[view.month]} {view.year}
            </span>
            <div className="cdate-nav-group">
              <button
                type="button"
                className="cdate-nav"
                aria-label="Next month"
                title="Next month"
                onClick={() => shiftMonth(1)}
              >
                ›
              </button>
              <button
                type="button"
                className="cdate-nav"
                aria-label="Next year"
                title="Next year"
                onClick={() => shiftMonth(12)}
              >
                »
              </button>
            </div>
          </div>

          <div className="cdate-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="cdate-grid">
            {cells.map((cell) => {
              const isSelected = cell.iso === value;
              const isToday = cell.iso === today;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  className={`cdate-day num${cell.inMonth ? "" : " is-outside"}${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
                  aria-label={formatDisplayDate(cell.iso)}
                  aria-pressed={isSelected}
                  onClick={() => pick(cell.iso)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="cdate-foot">
            <button
              type="button"
              className="cdate-foot-btn"
              onClick={() => pick(today)}
            >
              Today
            </button>
            {value && (
              <button
                type="button"
                className="cdate-foot-btn is-quiet"
                onClick={() => pick("")}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
