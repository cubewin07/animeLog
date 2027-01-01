import { expect, test } from './support';

test('⌘K logs the next episode from anywhere', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 4, total: 28 } });

  await page.goto('/library');
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: /Search/ });
  await expect(search).toBeFocused();
  await search.pressSequentially('log frieren');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option')).toContainText('Log Frieren episode 5');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('status').filter({ hasText: 'Episode 5 of Frieren logged' })).toBeVisible();
  await expect.poll(async () => (await journal.get<{ progress: number }>(`/seasons/${show.season}/`)).progress).toBe(5);
});

test('start a rewatch, score it, and see then beside now', async ({ page, journal }) => {
  const show = await journal.show({
    title: 'Mushishi',
    season: { status: 'COMPLETED', progress: 26, total: 26, rating: 8 },
  });

  await page.goto(`/show/${show.id}/rewatches`);
  await expect(page.getByText('No rewatches yet.')).toBeVisible();
  await page.getByRole('button', { name: '+ Start a rewatch' }).click();
  await page
    .getByRole('group', { name: 'Score for Mushishi rewatch' })
    .getByRole('button', { name: '10', exact: true })
    .click();
  await page.getByLabel('What you noticed this time').fill('Quieter the second time.');
  await page.getByRole('button', { name: 'Save rewatch' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Rewatch saved' })).toBeVisible();
  const card = page.locator('.rewatch-card');
  await expect(card.getByText('Quieter the second time.')).toBeVisible();
  await expect(card.locator('.then-now-score').first()).toHaveText('8');
});

test('the Recap steps through its slides with the keyboard', async ({ page, journal }) => {
  await journal.show({
    title: 'Mushishi',
    season: { status: 'COMPLETED', progress: 26, total: 26, rating: 9 },
  });
  const year = new Date().getFullYear();

  await page.goto(`/me/recap/${year}`);
  const track = page.getByRole('group', { name: /^Slide 1 of \d+$/ });
  await expect(track).toBeVisible();
  const total = Number((await track.getAttribute('aria-label'))!.match(/of (\d+)/)![1]);
  expect(total).toBeGreaterThan(1);

  await page.getByRole('button', { name: 'Next slide' }).click();
  await expect(page.getByRole('group', { name: `Slide 2 of ${total}` })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('group', { name: `Slide 1 of ${total}` })).toBeVisible();

  await page.getByRole('button', { name: 'Close recap' }).click();
  await expect(page).toHaveURL(/\/me$/);
});

test('the browser tab is named after the page', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi' });
  await page.goto('/library');
  await expect(page).toHaveTitle('Library · AnimeLog');
  await page.goto(`/show/${show.id}`);
  await expect(page).toHaveTitle('Mushishi · AnimeLog');
  await page.goto('/nowhere');
  await expect(page).toHaveTitle('Nothing here · AnimeLog');
  await page.getByRole('link', { name: 'Open the Library' }).click();
  await expect(page).toHaveURL(/\/library$/);
});
