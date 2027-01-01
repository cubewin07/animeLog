import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, toast } from './support';

const axe = async (page: Page) => {
  // From the top: a button half under the sticky bar is scrolled there, not too small.
  await page.evaluate(() => scrollTo(0, 0));
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
};

const done = { status: 'COMPLETED', progress: 12, total: 12 } as const;

test('a show keeps what was going on, beside what else you watched and worked on', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi', season: done });
  await journal.patch(`/seasons/${show.season}/`, { start_date: '2024-01-02', finish_date: '2024-02-01' });
  const near = await journal.show({ title: 'Frieren', cover: 'cover-dawn.png', season: { ...done, rating: 9 } });
  await journal.patch(`/seasons/${near.season}/`, { start_date: '2024-01-20', finish_date: '2024-03-01' });
  const far = await journal.show({ title: 'Monster', season: done });
  await journal.patch(`/seasons/${far.season}/`, { start_date: '2020-01-20', finish_date: '2020-03-01' });

  await page.goto(`/show/${show.id}`);
  const section = page.locator('.around-then');
  await expect(section.getByRole('listitem')).toHaveCount(1);
  await expect(section.getByRole('listitem')).toContainText('Frieren');
  await expect(section.getByRole('listitem')).toContainText('9/10');
  // The made-up Pulse days of config/e2e_pulse.py
  await expect(section.getByText('You were working on tiny-game: 7 commits and 2 h in focus on 2 days.')).toBeVisible();

  await section.getByRole('button', { name: 'Add what was going on' }).click();
  await axe(page);
  await section.getByLabel('Your life at the time').fill('With Mai, the week it rained.');
  await section.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('Saved');
  await expect(section.getByText('With Mai, the week it rained.')).toBeVisible();
  await page.reload();
  await expect(section.getByText('With Mai, the week it rained.')).toBeVisible();
  await axe(page);
  if (process.env.SHOTS) {
    await section.screenshot({ path: `${process.env.SHOTS}/around.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await section.scrollIntoViewIfNeeded();
    await section.screenshot({ path: `${process.env.SHOTS}/around-phone.png` });
  }
  await section.getByRole('link', { name: /Frieren/ }).click();
  await expect(page).toHaveURL(new RegExp(`/show/${near.id}`));
});

test('a planned show has no time yet, and one without dates says what is missing', async ({ page, journal }) => {
  const planned = await journal.show({ title: 'Mushishi', season: { status: 'PLAN_TO_WATCH' } });
  await page.goto(`/show/${planned.id}`);
  await expect(page.getByRole('heading', { name: 'Characters' })).toBeVisible();
  await expect(page.locator('.around-then')).toHaveCount(0);
  const undated = await journal.show({ title: 'Monster', season: { status: 'ON_HOLD', progress: 3 } });
  await journal.patch(`/seasons/${undated.season}/`, { start_date: null, finish_date: null });
  await page.goto(`/show/${undated.id}`);
  await expect(page.locator('.around-then')).toContainText('Add when you watched it');
});

test('a rewatch has a life of its own', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi', season: done });
  await journal.patch(`/seasons/${show.season}/`, {
    start_date: '2020-01-02',
    finish_date: '2020-02-01',
    context: 'With Mai.',
  });
  const near = await journal.show({ title: 'Frieren', season: done });
  await journal.patch(`/seasons/${near.season}/`, { start_date: '2024-01-20', finish_date: '2024-03-01' });
  await journal.post('/rewatches/', {
    target_type: 'season',
    target_id: show.season,
    start_date: '2024-02-01',
    finish_date: '2024-02-10',
  });
  await page.goto(`/show/${show.id}/rewatches`);
  await page.getByRole('button', { name: 'Edit rewatch' }).click();
  await page.getByLabel('Your life at the time').fill('Alone, in a new city.');
  await page.getByRole('button', { name: 'Save rewatch' }).click();
  const card = page.locator('.rewatch-card');
  await expect(card).toContainText('Alone, in a new city.');
  await card.getByRole('button', { name: /^Around this time/ }).click();
  await expect(card.getByRole('listitem')).toContainText('Frieren');
  await axe(page);
  if (process.env.SHOTS) await card.screenshot({ path: `${process.env.SHOTS}/rewatch.png` });
  await card.getByRole('button', { name: /^Then and now/ }).click();
  await expect(page.getByRole('dialog')).toContainText('With Mai.');
  await expect(page.getByRole('dialog')).toContainText('Alone, in a new city.');
  await axe(page);
});
