import { expect, test } from './support';

test('write a thought in Episode logged bar, open it in Journal read mode, step with arrows and close with Esc', async ({
  page,
  journal,
}) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 10, total: 28 } });
  await journal.note(show.season, 1, 'First memory.', 9);

  await page.goto('/');
  await page.getByRole('button', { name: 'Log episode 11' }).click();
  const bar = page.getByRole('region', { name: 'Episode 11 logged' });
  await expect(bar).toBeVisible();

  const thought = bar.getByLabel('One thought (optional)');
  await thought.fill('A quiet goodbye.');
  await thought.press('Enter');
  await expect(bar.getByRole('status')).toHaveText('Saved');

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Journal' }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByText('A quiet goodbye.')).toBeVisible();

  await page.getByRole('button', { name: /A quiet goodbye\./ }).click();
  const dialog = page.getByRole('dialog', { name: 'Read mode' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/read=/);
  await expect(dialog).toContainText('Read mode · 1 of 2');
  await expect(dialog).toContainText('A quiet goodbye.');

  await page.keyboard.press('ArrowRight');
  await expect(dialog).toContainText('Read mode · 2 of 2');
  await expect(dialog).toContainText('First memory.');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/read=/);
});

test('level chip and Me XP bar hide when Show XP and streak is turned off in Settings', async ({ page, journal }) => {
  await journal.show({ title: 'Vinland Saga', season: { progress: 3, total: 24 } });

  await page.goto('/');
  const chip = page.locator('.level-chip');
  await expect(chip).toBeVisible();
  await expect(chip).toContainText(/Level \d+/);

  await page.goto('/settings');
  const toggle = page.getByLabel('Show XP and streak');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(chip).toBeHidden();

  await page.locator('footer').getByRole('link', { name: 'Me' }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByRole('heading', { name: /^Last \d+ weeks$/ })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'XP to the next level' })).toBeHidden();

  await page.goto('/settings');
  await page.getByLabel('Show XP and streak').check();
  await expect(chip).toBeVisible();
});
