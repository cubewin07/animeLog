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

test('a drop says where it landed, and Undo puts it back', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await journal.show({ title: 'Vinland Saga' });
  await page.goto('/favorites');

  // From the shelf: Undo sends it back to the shelf.
  await page.getByRole('button', { name: 'Add to the end: Vinland Saga' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Vinland Saga is now #4 all-time' });
  await expect(toast).toBeVisible();
  await expect(page.locator('.rank-row.is-landed')).toContainText('Vinland Saga');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
  await expect(shelfCard(page, 'Vinland Saga')).toBeVisible();

  // A ranked row dragged elsewhere: Undo puts it back where it was.
  const rows = page.locator('.ranking .rank-row');
  const first = (await rows.nth(0).boundingBox())!;
  await mouseDrag(page, rows.nth(2), { x: first.x + 300, y: first.y + 4 });
  await expect.poll(() => order(page)).toEqual(['Ping Pong', 'Frieren', 'Mushishi']);
  await expect(page.getByRole('status').filter({ hasText: 'Ping Pong is now #1 all-time' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
});

test('take a show off the ranking with ×, and bring it back with Undo', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await page.goto('/favorites');
  await page.getByRole('button', { name: 'Take Mushishi off the ranking' }).click();
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Ping Pong']);
  await expect(shelfCard(page, 'Mushishi')).toBeVisible();

  await page.getByRole('status').filter({ hasText: 'Mushishi taken off the ranking' }).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
});

test('a ranked row let go over the shelf comes off the ranking', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await journal.show({ title: 'Vinland Saga' });
  await page.goto('/favorites');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

  const shelf = (await page.locator('.shelf').boundingBox())!;
  const row = page.locator('.ranking .rank-row').nth(0);
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(shelf.x + 60, shelf.y + 40, { steps: 12 });
  // The shelf says what letting go will do, without changing size under the pointer.
  await expect(page.locator('.shelf-drop')).toHaveText('Let go to take it off the ranking.');
  expect((await page.locator('.shelf').boundingBox())!.height).toBe(shelf.height);
  await page.mouse.up();

  await expect.poll(() => order(page)).toEqual(['Mushishi', 'Ping Pong']);
  await expect(shelfCard(page, 'Frieren')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Frieren taken off the ranking' })).toBeVisible();
});

test('a picked-up card jumps to the first or last place with Home and End', async ({ page, journal }) => {
  await threeRankedShows(journal);
  await page.goto('/favorites');
  const row = page.locator('.ranking .rank-row').nth(2);
  await row.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Home');
  await page.keyboard.press('Space');
  await expect.poll(() => order(page)).toEqual(['Ping Pong', 'Frieren', 'Mushishi']);
  // The row lands before the server has answered, and nothing can be picked up until it has.
  await expect(page.getByText('Ping Pong is now #1 all-time')).toBeVisible();

  await page.locator('.ranking .rank-row').nth(0).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
});

test("a show you haven't started isn't offered for ranking", async ({ page, journal }) => {
  await threeRankedShows(journal);
  await journal.show({ title: 'Vinland Saga' });
  await journal.show({ title: 'Pluto', season: { status: 'PLAN_TO_WATCH', total: 8 } });
  await page.goto('/favorites');
  await expect(shelfCard(page, 'Vinland Saga')).toBeVisible();
  await expect(shelfCard(page, 'Pluto')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Not ranked yet/ })).toContainText('1');
});

test("an unranked show's page leads to its card on the shelf", async ({ page, journal }) => {
  await threeRankedShows(journal);
  const show = await journal.show({ title: 'Vinland Saga' });
  await journal.show({ title: 'Monster' });
  await page.goto(`/show/${show.id}`);
  await page.getByRole('link', { name: 'Place it' }).click();

  await expect(page).toHaveURL(/\/favorites\/anime$/);
  const card = shelfCard(page, 'Vinland Saga');
  await expect(card).toBeFocused();
  await expect(card).toHaveClass(/is-pointed/);
  // Focus is on the card, so the keyboard places it from here.
  await page.keyboard.press('Space');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect.poll(() => order(page)).toEqual(['Vinland Saga', 'Frieren', 'Mushishi', 'Ping Pong']);

  // Once it has a place, the page shows the number instead.
  await page.goto(`/show/${show.id}`);
  await expect(page.getByRole('link', { name: 'Place it' })).toHaveCount(0);
  await expect(page.locator('.stats')).toContainText('#1');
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

test.describe('drags that go wrong', () => {
  test('a keyboard pick-up ends when focus leaves the row', async ({ page, journal }) => {
    await threeRankedShows(journal);
    await page.goto('/favorites');
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

    await page.locator('.ranking .rank-row').nth(0).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.getByRole('link', { name: 'All-time' }).focus();
    await expect(page.locator('[role="status"][aria-live="assertive"]')).toHaveText('Frieren put back.');
    await expect(page.locator('.rank-row.is-held')).toHaveCount(0);

    // And the mouse works again straight away.
    const rows = page.locator('.ranking .rank-row');
    const last = (await rows.nth(2).boundingBox())!;
    await mouseDrag(page, rows.nth(0), { x: last.x + 40, y: last.y + last.height - 4 });
    await expect.poll(() => order(page)).toEqual(['Mushishi', 'Ping Pong', 'Frieren']);
  });

  test('a mouse drag whose release was missed ends on the next move', async ({ page, journal }) => {
    await threeRankedShows(journal);
    await page.goto('/favorites');
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

    const first = (await page.locator('.ranking .rank-row').nth(0).boundingBox())!;
    await page.mouse.move(first.x + 40, first.y + 20);
    await page.mouse.down();
    await page.mouse.move(first.x + 40, first.y + 140, { steps: 8 });
    await expect(page.locator('.rank-lifted')).toBeVisible();
    // The button came up somewhere the page never heard about (another window, a context menu).
    await page.evaluate(() =>
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', buttons: 0, clientX: 100, clientY: 100 }))
    );
    await expect(page.locator('.rank-lifted')).toHaveCount(0);
    expect(await order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);
    await page.mouse.up();
  });

  test('another pointer does not move or drop the card', async ({ page, journal }) => {
    await threeRankedShows(journal);
    await page.goto('/favorites');
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

    const first = (await page.locator('.ranking .rank-row').nth(0).boundingBox())!;
    await page.mouse.move(first.x + 40, first.y + 20);
    await page.mouse.down();
    await page.mouse.move(first.x + 40, first.y + 60, { steps: 8 });
    await page.evaluate(() =>
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99, pointerType: 'touch', clientX: 10, clientY: 800 }))
    );
    await expect(page.locator('.rank-lifted')).toBeVisible();
    await page.mouse.up();
  });

  test('a list drop that fails can be tried again', async ({ page, journal }) => {
    await threeRankedShows(journal);
    const list = await journal.post<{ id: number }>('/rank-lists/', { name: 'Comfort', kind: 'anime' });
    const all = await journal.get<{ entries: { target: { id: number } }[] }>('/rankings/anime/');
    await journal.post(`/rank-lists/${list.id}/items/`, { target: { type: 'series', id: all.entries[0].target.id } });
    await page.goto(`/favorites?list=${list.id}`);
    await expect.poll(() => order(page)).toEqual(['Frieren']);

    let failed = false;
    await page.route('**/api/rankings/anime/place/**', async (route) => {
      if (failed) return route.fallback();
      failed = true;
      await route.fulfill({ status: 500, body: 'no' });
    });
    await page.route('**/api/rankings/anime/place', async (route) => {
      if (failed) return route.fallback();
      failed = true;
      await route.fulfill({ status: 500, body: 'no' });
    });
    const row = (await page.locator('.ranking .rank-row').nth(0).boundingBox())!;
    await mouseDrag(page, shelfCard(page, 'Ping Pong'), { x: row.x + 200, y: row.y + row.height - 4 });
    await expect.poll(() => failed).toBe(true);
    await expect.poll(() => order(page)).toEqual(['Frieren']);

    await expect(page.locator('.ranking')).toHaveAttribute('aria-busy', 'false');
    const again = (await page.locator('.ranking .rank-row').nth(0).boundingBox())!;
    await mouseDrag(page, shelfCard(page, 'Ping Pong'), { x: again.x + 200, y: again.y + again.height - 4 });
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Ping Pong']);
  });
});

test.describe('on a phone, for fingers', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('buttons are at least 44px and pinch-zoom still works on rows and cards', async ({ page, journal }) => {
    await threeRankedShows(journal);
    await journal.show({ title: 'Vinland Saga' });
    await page.goto('/favorites');
    await expect.poll(() => order(page)).toEqual(['Frieren', 'Mushishi', 'Ping Pong']);

    for (const button of [
      page.getByRole('button', { name: 'Move Mushishi up' }),
      page.getByRole('button', { name: 'Add to the end: Vinland Saga' }),
    ]) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    for (const card of [page.locator('.ranking .rank-row').first(), shelfCard(page, 'Vinland Saga')]) {
      // "manipulation" is the browser's name for pan-x pan-y pinch-zoom.
      expect(await card.evaluate((el) => getComputedStyle(el).touchAction)).toMatch(/pinch-zoom|manipulation/);
    }
  });

  test('a keyboard drag keeps the row on screen', async ({ page, journal }) => {
    for (let i = 1; i <= 14; i++) {
      const show = await journal.show({ title: `Show ${String(i).padStart(2, '0')}` });
      await journal.rank('anime', { type: 'series', id: show.id });
    }
    await page.goto('/favorites');
    await expect.poll(async () => (await order(page)).length).toBe(14);

    await page.locator('.ranking .rank-row').nth(0).focus();
    await page.keyboard.press('Space');
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(400);
    const held = (await page.locator('.rank-row.is-held').boundingBox())!;
    expect(held.y).toBeGreaterThanOrEqual(0);
    expect(held.y + held.height).toBeLessThanOrEqual(844);
    await page.keyboard.press('Escape');
  });
});

test('a ranked show says your score and its genres, to help you order it', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi', genres: ['Mystery'], season: { total: 26, rating: 9 } });
  await journal.rank('anime', { type: 'series', id: show.id });

  await page.goto('/favorites');
  const row = page.locator('.ranking .rank-row', { hasText: 'Mushishi' });
  await expect(row).toContainText('9/10');
  await expect(row).toContainText('Mystery');
  await expect(row).toContainText('26 episodes');
});
