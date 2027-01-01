import type { CSSProperties, ReactNode } from 'react';
import { hashTint, tintPalette } from './tint';
import './generatedCover.css';

export type GeneratedCoverSlot = 'finale' | 'hero' | 'watching' | 'wall' | 'compact' | 'swatch';

export interface GeneratedCoverProps {
  title: string;
  japaneseTitle?: string | null;
  slot?: GeneratedCoverSlot;
  className?: string;
  decorative?: boolean;
  showEnglishSubtitle?: boolean;
  children?: ReactNode;
}

/** Deterministic 2:3 cover rendered from the show's tint when no cover image is set (DESIGN §3). */
export function GeneratedCover({
  title,
  japaneseTitle,
  slot = 'wall',
  className,
  decorative = false,
  showEnglishSubtitle = false,
  children,
}: GeneratedCoverProps) {
  const palette = tintPalette(hashTint(title), 'dark');
  const style = {
    '--cover-bg': palette.coverBg,
    '--cover-ink': palette.coverInk,
  } as CSSProperties;
  const jp = japaneseTitle?.trim() || '';
  // Too small for a title: one glyph, and the name sits beside it anyway.
  const mono = slot === 'compact';
  const showText = slot !== 'swatch' && !mono;
  const showEnglish = showText && (!jp || showEnglishSubtitle);

  return (
    <span
      className={`gen-cover is-${slot}${className ? ` ${className}` : ''}`}
      style={style}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${title} cover` })}
    >
      <span className="gen-cover-shade" aria-hidden="true" />
      {mono && (
        <span className="gen-cover-mono" lang={jp ? 'ja' : undefined} aria-hidden="true">
          {Array.from(jp || title.trim())[0]?.toUpperCase() ?? ''}
        </span>
      )}
      {showText && jp && (
        <span className="gen-cover-jp" lang="ja" aria-hidden="true">
          {jp}
        </span>
      )}
      {showEnglish && (
        <span className="gen-cover-en" aria-hidden="true">
          {title}
        </span>
      )}
      {children}
    </span>
  );
}
