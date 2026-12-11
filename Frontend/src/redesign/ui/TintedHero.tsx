import type { ReactNode } from 'react';
import { tintVars, useShowTint, type TintSeries } from './tint';
import { useResolvedTheme } from './useResolvedTheme';
import './tintedHero.css';

export interface TintedHeroProps {
  series?: TintSeries | null;
  variant: 'card' | 'full';
  as?: 'section' | 'div' | 'article' | 'main';
  bordered?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  children: ReactNode;
}

/**
 * Container for the allowed glow surfaces (Watching card, Show/Character hero, Finale, Recap, Journal read mode).
 * Computes per-show tint tokens and binds them only on its own root element (DESIGN §4).
 */
export function TintedHero({
  series,
  variant,
  as: Tag = 'section',
  bordered = false,
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  children,
}: TintedHeroProps) {
  const theme = useResolvedTheme();
  const tint = useShowTint(series, theme);
  const classes = `tinted-hero is-${variant}${bordered ? ' is-bordered' : ''}${className ? ` ${className}` : ''}`;

  return (
    <Tag
      className={classes}
      style={tintVars(tint)}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
    >
      {children}
    </Tag>
  );
}
