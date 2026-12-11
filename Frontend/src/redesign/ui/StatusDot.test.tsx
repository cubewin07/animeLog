import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StatusDot } from './StatusDot';

describe('StatusDot', () => {
  it('renders an aria-hidden SVG shape and visible label for all five AnimeStatus values', () => {
    const cases = [
      ['WATCHING', 'Watching', 'is-watching'],
      ['COMPLETED', 'Finished', ''],
      ['PLAN_TO_WATCH', 'Plan to watch', ''],
      ['ON_HOLD', 'On hold', ''],
      ['DROPPED', 'Dropped', ''],
    ] as const;

    for (const [status, label, watchingClass] of cases) {
      const html = renderToStaticMarkup(createElement(StatusDot, { status }));
      expect(html).toContain('<svg');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain(`<span>${label}</span>`);
      if (watchingClass) expect(html).toContain(watchingClass);
    }

    const onHoldHtml = renderToStaticMarkup(createElement(StatusDot, { status: 'ON_HOLD' }));
    expect(onHoldHtml).toContain('<path');

    const droppedHtml = renderToStaticMarkup(createElement(StatusDot, { status: 'DROPPED' }));
    expect(droppedHtml).toContain('stroke-dasharray');
  });

  it('accepts ShowStatus values with the updated labels', () => {
    expect(renderToStaticMarkup(createElement(StatusDot, { status: 'plan_to_watch' }))).toContain('Plan to watch');
    expect(renderToStaticMarkup(createElement(StatusDot, { status: 'on_hold' }))).toContain('On hold');
    expect(renderToStaticMarkup(createElement(StatusDot, { status: 'dropped' }))).toContain('Dropped');
    expect(renderToStaticMarkup(createElement(StatusDot, { status: 'planned' }))).toContain('Plan to watch');
    expect(renderToStaticMarkup(createElement(StatusDot, { status: 'paused' }))).toContain('On hold');
  });
});
