import type { Page } from '@playwright/test';
import { expect, test, type JournalType as Journal } from './support';

const order = (page: Page) => page.locator('.ranking .rank-row .rank-text b').allTextContents();

async function threeRankedShows(journal: Journal) {
  for (const title of ['Frieren', 'Mushishi', 'Ping Pong']) {
    const show = await journal.show({ title, genres: ['Drama'] });
    await journal.rank('anime', { type: 'series', id: show.id });
  }
}

test('place a show from "Not ranked yet", then move it with the arrows', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await journal.show({ title: 'Vinland Saga' });

  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
  await page.getByRole('button', { name: 'Place Vinland Saga' }).click();
  await page.getByRole('button', { name: 'Place Vinland Saga here' }).nth(1).click();
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Vinland Saga', 'Mushishi', 'Ping Pong']);

  await page.getByRole('button', { name: 'Move Vinland Saga up' }).click();
  await expect.poll(() => order(page)).toEqual(['Vinland Saga', 'Frieren', 'Mushishi', 'Ping Pong']);
  await expect(page.getByRole('button', { name: 'Move Vinland Saga up' })).toBeDisabled();
});

test('drag a row with the mouse', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

  const rows = page.locator('.ranking .rank-row');
  const last = rows.nth(2);
  const box = (await last.boundingBox())!;
  await rows
    .nth(0)
    .locator('.rank-handle')
    .dragTo(last, { targetPosition: { x: 40, y: box.height - 6 } });
  await expect.poll(() => order(page)).toEqual(['Mushishi', 'Ping Pong', 'Frieren']);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('drag a row with a finger', async ({ page, journal, context }) => {
    await threeRankedShows(journal);
    await page.goto('/favorites');
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

    const handle = (await page.locator('.ranking .rank-row').nth(2).locator('.rank-handle').boundingBox())!;
    const first = (await page.locator('.ranking .rank-row').nth(0).boundingBox())!;
    const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
    const to = { x: from.x, y: first.y + 6 };

    // Real touch events, so the browser makes touch pointer events as a finger would.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= 8; step++) {
      const y = from.y + ((to.y - from.y) * step) / 8;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y }] });
    }
    await expect(page.locator('.rank-row.is-over-top')).toContainText('Frieren');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    await expect.poll(() => order(page)).toEqual(['Ping Pong', 'Frieren', 'Mushishi']);
  });
});
