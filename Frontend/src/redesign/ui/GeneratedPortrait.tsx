import type { CSSProperties, ReactNode } from 'react';
import { hashTint, tintPalette } from './tint';
import './generatedCover.css';

export interface GeneratedPortraitProps {
  name: string;
  /** The character's show: the portrait takes that show's colour, so a cast reads as one family. */
  showTitle?: string | null;
  className?: string;
  decorative?: boolean;
  children?: ReactNode;
}

/** "Himmel the Hero" → "HH", "Kurisu Makise" → "KM", "Eren" → "E". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = Array.from(words[0])[0] ?? '';
  if (words.length === 1) return first.toUpperCase();
  const last = Array.from(words[words.length - 1])[0] ?? '';
  return `${first}${last}`.toUpperCase();
}

/** A character with no portrait yet: their initials on their show's colour, never an empty box. */
export function GeneratedPortrait({ name, showTitle, className, decorative = false, children }: GeneratedPortraitProps) {
  const palette = tintPalette(hashTint(showTitle?.trim() || name), 'dark');
  const style = { '--cover-bg': palette.coverBg, '--cover-ink': palette.coverInk } as CSSProperties;
  return (
    <span
      className={`gen-cover gen-portrait${className ? ` ${className}` : ''}`}
      style={style}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${name}, no portrait yet` })}
    >
      <span className="gen-cover-shade" aria-hidden="true" />
      <span className="gen-portrait-initials" aria-hidden="true">
        {initials(name)}
      </span>
      {children}
    </span>
  );
}
