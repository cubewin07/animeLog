import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GeneratedCover } from './GeneratedCover';

describe('GeneratedCover', () => {
  it('renders vertical Japanese title when present and omits English by default', () => {
    const html = renderToStaticMarkup(
      createElement(GeneratedCover, {
        title: "Frieren: Beyond Journey's End",
        japaneseTitle: '葬送のフリーレン',
        slot: 'hero',
      })
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Frieren: Beyond Journey&#x27;s End cover"');
    expect(html).toContain('lang="ja"');
    expect(html).toContain('葬送のフリーレン');
    expect(html).not.toContain('gen-cover-en');
    expect(html).toContain('--cover-bg:#');
    expect(html).toContain('--cover-ink:#F4F1EA');
  });

  it('falls back to English title when japaneseTitle is missing, and supports showEnglishSubtitle', () => {
    const fallback = renderToStaticMarkup(createElement(GeneratedCover, { title: 'Mushishi', slot: 'wall' }));
    expect(fallback).toContain('gen-cover-en');
    expect(fallback).toContain('Mushishi');
    expect(fallback).not.toContain('gen-cover-jp');

    const withBoth = renderToStaticMarkup(
      createElement(GeneratedCover, {
        title: 'Frieren',
        japaneseTitle: '葬送のフリーレン',
        slot: 'watching',
        showEnglishSubtitle: true,
      })
    );
    expect(withBoth).toContain('gen-cover-jp');
    expect(withBoth).toContain('gen-cover-en');
  });

  it('omits text for swatch slot and supports decorative aria-hidden mode', () => {
    const html = renderToStaticMarkup(
      createElement(GeneratedCover, {
        title: 'Steins;Gate',
        japaneseTitle: 'シュタインズ・ゲート',
        slot: 'swatch',
        decorative: true,
      })
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain('gen-cover-jp');
    expect(html).not.toContain('gen-cover-en');
  });
});
