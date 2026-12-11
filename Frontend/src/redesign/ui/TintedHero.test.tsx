import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TintedHero } from './TintedHero';

describe('TintedHero', () => {
  it('binds per-show tint variables on its own root element for card and full variants', () => {
    const cardHtml = renderToStaticMarkup(
      <TintedHero series={{ title: 'Frieren', image_url: null }} variant="card" aria-label="Now watching">
        <span>Card body</span>
      </TintedHero>
    );
    expect(cardHtml).toContain('class="tinted-hero is-card"');
    expect(cardHtml).toContain('aria-label="Now watching"');
    expect(cardHtml).toContain('--tint:#');
    expect(cardHtml).toContain('--tint-glow:linear-gradient');
    expect(cardHtml).toContain('--cover-bg:#');
    expect(cardHtml).toContain('--cover-ink:#F4F1EA');
    expect(cardHtml).toContain('<span>Card body</span>');

    const fullHtml = renderToStaticMarkup(
      <TintedHero series={{ title: 'Steins;Gate', image_url: null }} variant="full" as="div" bordered>
        Hero body
      </TintedHero>
    );
    expect(fullHtml.startsWith('<div class="tinted-hero is-full is-bordered"')).toBe(true);
  });

  it('renders cleanly when series is null or undefined and omits is-bordered by default', () => {
    const nullHtml = renderToStaticMarkup(
      <TintedHero series={null} variant="full" as="main">
        Fallback
      </TintedHero>
    );
    expect(nullHtml.startsWith('<main class="tinted-hero is-full"')).toBe(true);
    expect(nullHtml).not.toContain('is-bordered');
    expect(nullHtml).toContain('--tint:#');
    expect(nullHtml).toContain('Fallback');
  });
});
