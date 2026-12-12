import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import "./select.css";

export interface SelectOption {
  value: string;
  label: string;
  /** Optional secondary line or right-aligned hint shown inside the dropdown menu. */
  description?: string;
  /** Optional leading visual (e.g. StatusDot, cover swatch, or icon). */
  leading?: ReactNode;
  /** Extra keywords matched by the dropdown search input. */
  keywords?: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  /** Accessible name when there is no visible <label htmlFor={id}>. */
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
  className?: string;
  /** Show a search input inside the menu. Defaults to true when options.length >= 8. */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Show an inline clear button when value !== clearValue. */
  clearable?: boolean;
  clearValue?: string;
  clearLabel?: string;
  /** Minimum menu width in px (defaults to trigger width). */
  menuMinWidth?: number;
  /** Horizontal alignment of the dropdown popover relative to the trigger. */
  align?: "start" | "end";
}

/** Pure filter helper for Select options (matches label, description, or keywords). */
export function filterSelectOptions(
  options: readonly SelectOption[],
  query: string,
): SelectOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...options];
  return options.filter((opt) => {
    const hay = `${opt.label} ${opt.description ?? ""} ${opt.keywords ?? ""}`.toLowerCase();
    return hay.includes(q);
  });
}

/** Next enabled index in `direction` (+1 or -1), wrapping around; -1 if none enabled. */
export function nextEnabledIndex(
  options: readonly SelectOption[],
  current: number,
  direction: 1 | -1,
): number {
  const n = options.length;
  if (n === 0) return -1;
  for (let step = 1; step <= n; step++) {
    const idx = (current + direction * step + n) % n;
    if (!options[idx].disabled) return idx;
  }
  return -1;
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? "cselect-chevron is-open" : "cselect-chevron"}
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 6l4 4 4-4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className="cselect-check"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.5 8.5l3 3 6-6.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Custom accessible Select / Combobox with search, rich option visuals,
 * optional clear button, viewport-aware upward flip, and full keyboard nav.
 */
export function Select({
  id,
  value,
  options,
  onChange,
  placeholder = "Select…",
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  disabled = false,
  className,
  searchable,
  searchPlaceholder = "Filter options…",
  clearable = false,
  clearValue = "",
  clearLabel = "Clear selection",
  menuMinWidth,
  align = "start",
}: SelectProps) {
  const autoId = useId();
  const controlId = id ?? `cselect-${autoId}`;
  const listboxId = `${controlId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [popoverStyle, setPopoverStyle] = useState<{
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
    minWidth: number;
    dropUp: boolean;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const showSearch = searchable ?? options.length >= 8;
  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );
  const filtered = useMemo(
    () => (showSearch ? filterSelectOptions(options, query) : [...options]),
    [options, query, showSearch],
  );

  // Position the popover in viewport coordinates (`position: fixed`) so it escapes dialog overflow clipping.
  useLayoutEffect(() => {
    if (!open) {
      setPopoverStyle(null);
      return;
    }
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const dropUp = spaceBelow < 280 && spaceAbove > spaceBelow;
      const width = Math.max(rect.width, menuMinWidth ?? 0);
      const pos: {
        top?: number;
        bottom?: number;
        left?: number;
        right?: number;
        minWidth: number;
        dropUp: boolean;
      } = { minWidth: width, dropUp };
      if (dropUp) {
        pos.bottom = window.innerHeight - rect.top + 4;
      } else {
        pos.top = rect.bottom + 4;
      }
      if (align === "end") {
        pos.right = Math.max(8, window.innerWidth - rect.right);
      } else {
        pos.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      }
      setPopoverStyle(pos);
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, align, menuMinWidth]);

  // Focus search input (or listbox) when opened, and highlight current selection.
  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(-1);
      return;
    }
    const selIdx = filtered.findIndex((opt) => opt.value === value && !opt.disabled);
    setActiveIndex(selIdx >= 0 ? selIdx : nextEnabledIndex(filtered, -1, 1));
    if (showSearch) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep activeIndex valid when filter query changes.
  useEffect(() => {
    if (!open) return;
    const selIdx = filtered.findIndex((opt) => opt.value === value && !opt.disabled);
    setActiveIndex(selIdx >= 0 ? selIdx : nextEnabledIndex(filtered, -1, 1));
  }, [query, filtered, open, value]);

  // Scroll active option into view.
  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  // Close on outside click or focus leaving the widget.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const commit = (option: SelectOption) => {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (disabled) return;

    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((cur) => nextEnabledIndex(filtered, cur, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((cur) =>
        nextEnabledIndex(filtered, cur < 0 ? 0 : cur, -1),
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(nextEnabledIndex(filtered, -1, 1));
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(nextEnabledIndex(filtered, 0, -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeIndex >= 0 && filtered[activeIndex]) {
        commit(filtered[activeIndex]);
      }
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (!showSearch && event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      // Quick type-ahead for non-searchable selects.
      const char = event.key.toLowerCase();
      const start = activeIndex >= 0 ? activeIndex : -1;
      for (let step = 1; step <= filtered.length; step++) {
        const idx = (start + step) % filtered.length;
        if (!filtered[idx].disabled && filtered[idx].label.toLowerCase().startsWith(char)) {
          setActiveIndex(idx);
          break;
        }
      }
    }
  };

  const canClear = clearable && !disabled && value !== clearValue;
  const activeOptionId =
    open && activeIndex >= 0 && filtered[activeIndex]
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  return (
    <div
      ref={rootRef}
      className={`cselect${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}`}
      onKeyDown={handleKeyDown}
    >
      <div className="cselect-control">
        <button
          ref={triggerRef}
          id={controlId}
          type="button"
          role="combobox"
          className="cselect-trigger"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-activedescendant={!showSearch ? activeOptionId : undefined}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span className="cselect-value">
            {selected?.leading && (
              <span className="cselect-leading" aria-hidden="true">
                {selected.leading}
              </span>
            )}
            <span className={selected ? "cselect-label" : "cselect-label is-placeholder"}>
              {selected ? selected.label : placeholder}
            </span>
          </span>
          <ChevronIcon open={open} />
        </button>
        {canClear && (
          <button
            type="button"
            className="cselect-clear"
            aria-label={clearLabel}
            onClick={(e) => {
              e.stopPropagation();
              onChange(clearValue);
              triggerRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>

      {open && popoverStyle && (
        <div
          className={`cselect-popover${popoverStyle.dropUp ? " is-up" : ""}`}
          style={{
            top: popoverStyle.top,
            bottom: popoverStyle.bottom,
            left: popoverStyle.left,
            right: popoverStyle.right,
            minWidth: `${popoverStyle.minWidth}px`,
          }}
        >
          {showSearch && (
            <div className="cselect-search-wrap">
              <input
                ref={searchRef}
                type="search"
                className="cselect-search"
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            className="cselect-list"
          >
            {filtered.length === 0 ? (
              <p className="cselect-empty">No matches</p>
            ) : (
              filtered.map((option, idx) => {
                const isSelected = option.value === value;
                const isActive = idx === activeIndex;
                return (
                  <div
                    key={option.value}
                    id={`${listboxId}-opt-${idx}`}
                    data-index={idx}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    className={`cselect-option${isSelected ? " is-selected" : ""}${isActive ? " is-active" : ""}${option.disabled ? " is-disabled" : ""}`}
                    onMouseEnter={() => {
                      if (!option.disabled) setActiveIndex(idx);
                    }}
                    onMouseDown={(e) => {
                      // Prevent trigger blur before click commits.
                      e.preventDefault();
                      commit(option);
                    }}
                  >
                    {option.leading && (
                      <span className="cselect-leading" aria-hidden="true">
                        {option.leading}
                      </span>
                    )}
                    <span className="cselect-option-text">
                      <span className="cselect-option-label">{option.label}</span>
                      {option.description && (
                        <span className="cselect-option-desc">
                          {option.description}
                        </span>
                      )}
                    </span>
                    {isSelected && <CheckIcon />}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
