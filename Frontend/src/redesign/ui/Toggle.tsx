import type { ReactNode } from "react";
import "./toggle.css";

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** Custom accessible sliding switch preserving native <input type="checkbox"> semantics. */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
  className,
}: ToggleSwitchProps) {
  return (
    <label className={className ? `ctoggle ${className}` : "ctoggle"}>
      <input
        type="checkbox"
        role="switch"
        className="ctoggle-input"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="ctoggle-label">{label}</span>
    </label>
  );
}

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** Custom paper-and-ink checkbox preserving native <input type="checkbox"> semantics. */
export function Checkbox({
  checked,
  onChange,
  label,
  disabled = false,
  className,
}: CheckboxProps) {
  return (
    <label className={className ? `ccheck ${className}` : "ccheck"}>
      <input
        type="checkbox"
        className="ccheck-input"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="ccheck-label">{label}</span>
    </label>
  );
}
