import { expect, test, toast } from './support';

test('quick log three episodes in a row, amend one, and undo the last', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 10, total: 28 } });

  await page.goto('/');
  await expect(page.getByText('10 of 28 watched')).toBeVisible();

  await page.getByRole('button', { name: 'Log episode 11' }).click();
  await expect(page.getByText('11 of 28 watched')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Episode 11 logged' })).toBeVisible();

  await page.getByRole('button', { name: 'Log episode 12' }).click();
  await expect(page.getByText('12 of 28 watched')).toBeVisible();
  const bar12 = page.getByRole('region', { name: 'Episode 12 logged' });
  await expect(bar12).toBeVisible();

  const eight = bar12.getByRole('group', { name: 'Score' }).getByRole('button', { name: '8', exact: true });
  await eight.click();
  await expect(eight).toHaveAttribute('aria-pressed', 'true');

  const thought = bar12.getByLabel('One thought (optional)');
  await thought.fill('Great dialogue.');
  await thought.press('Enter');
  await expect(bar12.getByRole('status')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Log episode 13' }).click();
  await expect(page.getByText('13 of 28 watched')).toBeVisible();
  const bar13 = page.getByRole('region', { name: 'Episode 13 logged' });
  await expect(bar13).toBeVisible();

  await bar13.getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page)).toHaveText('Episode 13 unlogged');
  await expect(bar13).toBeHidden();
  await expect(page.getByText('12 of 28 watched')).toBeVisible();
  await expect.poll(async () => (await journal.get<{ progress: number }>(`/seasons/${show.season}/`)).progress).toBe(12);

  await page.goto('/journal');
  await expect(page.getByText('Great dialogue.')).toBeVisible();
});

test('pressing S on a show page opens the moment editor for that show', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Vinland Saga', season: { progress: 5, total: 24 } });

  await page.goto(`/show/${show.id}`);
  await expect(page.getByRole('heading', { name: 'Vinland Saga' })).toBeVisible();

  await page.keyboard.press('s');
  await expect(page.getByRole('dialog', { name: /New scene · Vinland Saga/ })).toBeVisible();
});
