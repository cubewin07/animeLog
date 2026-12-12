import type { BrowserContext, Locator, Page } from '@playwright/test';
import { expect, test, type JournalType as Journal } from './support';

const order = (page: Page) => page.locator('.ranking .rank-row .rank-text b').allTextContents();
const shelfCard = (page: Page, title: string) => page.locator('.shelf-card', { hasText: title });

async function threeRankedShows(journal: Journal) {
  for (const title of ['Frieren', 'Mushishi', 'Ping Pong']) {
    const show = await journal.show({ title, genres: ['Drama'] });
    await journal.rank('anime', { type: 'series', id: show.id });
  }
}

/** A mouse drag in small steps, the way a hand moves (the drag starts after 6px). */
async function mouseDrag(page: Page, from: Locator, to: { x: number; y: number }) {
  const box = (await from.boundingBox())!;
  const start = { x: box.x + 40, y: box.y + Math.min(24, box.height / 2) };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

/** A finger: real touch events, held still long enough to pick the card up, then moved. */
async function fingerDrag(page: Page, context: BrowserContext, from: Locator, to: { x: number; y: number }) {
  const box = (await from.boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + 20 };
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await page.waitForTimeout(300);
  for (let step = 1; step <= 10; step++) {
    const point = { x: start.x + ((to.x - start.x) * step) / 10, y: start.y + ((to.y - start.y) * step) / 10 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('drag a show from the shelf into place #2', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await journal.show({ title: 'Vinland Saga' });

  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
  const second = (await page.locator('.ranking .rank-row').nth(1).boundingBox())!;
  await mouseDrag(page, shelfCard(page, 'Vinland Saga'), { x: second.x + 300, y: second.y + 8 });

  await expect.poll(() => order(page)).toEqual(['Frieren', 'Vinland Saga', 'Mushishi', 'Ping Pong']);
  await expect(page.getByRole('heading', { name: /Not ranked yet/ })).toContainText('0');
});

test('Add to the end', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await journal.show({ title: 'Vinland Saga' });

  await page.goto('/favorites');
  await page.getByRole('button', { name: 'Add to the end: Vinland Saga' }).click();
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong', 'Vinland Saga']);
});

test('drag a row with the mouse', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

  const rows = page.locator('.ranking .rank-row');
  const last = (await rows.nth(2).boundingBox())!;
  await mouseDrag(page, rows.nth(0), { x: last.x + 40, y: last.y + last.height - 4 });
  await expect.poll(() => order(page)).toEqual(['Mushishi', 'Ping Pong', 'Frieren']);
});

test('pick up with the keyboard', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

  await page.locator('.ranking .rank-row').nth(2).focus();
  await page.keyboard.press('Space');
  const status = page.locator('[role="status"][aria-live="assertive"]');
  await expect(status).toHaveText(/^Picked up Ping Pong\. Place 3 of 3\./);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(status).toHaveText('Place 1 of 3.');
  await page.keyboard.press('Space');

  await expect.poll(() => order(page)).toEqual(['Ping Pong', 'Frieren', 'Mushishi']);
  await expect(status).toHaveText('Ping Pong dropped at place 1.');
});

test('Escape puts a picked-up row back', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

  await page.locator('.ranking .rank-row').nth(0).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="status"][aria-live="assertive"]')).toHaveText('Frieren put back.');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
});

test('a click on ↑ is not a drag', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await page.goto('/favorites');
  await page.getByRole('button', { name: 'Move Mushishi up' }).click();
  await expect.poll(() => order(page)).toEqual(['Mushishi', 'Frieren', 'Ping Pong']);
  await expect(page.getByRole('button', { name: 'Move Mushishi up' })).toBeDisabled();
});

test('drag the first one in', async ({ page, journal }) => {
  await journal.show({ title: 'Vinland Saga' });
  await page.goto('/favorites');
  await expect(page.getByText('Drag something here, or use Add to the end.')).toBeVisible();

  const zone = (await page.locator('.ranking').boundingBox())!;
  await mouseDrag(page, shelfCard(page, 'Vinland Saga'), { x: zone.x + 200, y: zone.y + 40 });
  await expect.poll(() => order(page)).toEqual(['Vinland Saga']);
});

test('a card let go over the shelf stays unranked', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await journal.show({ title: 'Vinland Saga' });
  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

  const shelf = (await page.locator('.shelf').boundingBox())!;
  await mouseDrag(page, shelfCard(page, 'Vinland Saga'), { x: shelf.x + 60, y: shelf.y + shelf.height - 10 });
  await expect(shelfCard(page, 'Vinland Saga')).toBeVisible();
  expect(await order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
});

test('in a list, a card from the shelf joins the list', async ({ page, journal }) => {
  await threeRankedShows(journal);
  const list = await journal.post<{ id: number }>('/rank-lists/', { name: 'Comfort', kind: 'anime' });
  await page.goto(`/favorites?list=${list.id}`);
  await expect(page.getByRole('heading', { name: /Add to Comfort/ })).toBeVisible();

  const zone = (await page.locator('.ranking').boundingBox())!;
  await mouseDrag(page, shelfCard(page, 'Mushishi'), { x: zone.x + 200, y: zone.y + 40 });
  await expect.poll(() => order(page)).toEqual(['Mushishi']);
  await expect(page.locator('.ranking')).toHaveAttribute('aria-busy', 'false');
  // Joining the list doesn't move it all-time.
  const all = await journal.get<{ entries: { target: { title: string } }[] }>('/rankings/anime/');
  expect(all.entries.map((e) => e.target.title)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('drag a row with a finger', async ({ page, journal, context }) => {
    await threeRankedShows(journal);
    await page.goto('/favorites');
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

    const rows = page.locator('.ranking .rank-row');
    const first = (await rows.nth(0).boundingBox())!;
    await fingerDrag(page, context, rows.nth(2), { x: first.x + first.width / 2, y: first.y + 6 });
    await expect.poll(() => order(page)).toEqual(['Ping Pong', 'Frieren', 'Mushishi']);
  });

  test('long-press a shelf card and drag it in', async ({ page, journal, context }) => {
    await threeRankedShows(journal);
    await journal.show({ title: 'Vinland Saga' });
    await page.goto('/favorites');
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

    const first = (await page.locator('.ranking .rank-row').nth(0).boundingBox())!;
    await fingerDrag(page, context, shelfCard(page, 'Vinland Saga'), { x: first.x + first.width / 2, y: first.y + 6 });
    await expect.poll(() => order(page)).toEqual(['Vinland Saga', 'Frieren', 'Mushishi', 'Ping Pong']);
  });
});
