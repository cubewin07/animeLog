import { expect, test, toast } from './support';

test('mark everything fully watched as finished at once, and undo it', async ({ page, journal }) => {
  const one = await journal.show({ title: 'Ping Pong', season: { progress: 11, total: 11 } });
  await journal.show({ title: 'Mushishi', season: { progress: 26, total: 26 } });
  await journal.show({ title: 'Frieren', season: { progress: 5, total: 28 } });
  const season = () => journal.get<{ status: string; finish_date: string | null }>(`/seasons/${one.season}/`);

  await page.goto('/');
  await page.getByRole('button', { name: 'Mark all 2 finished' }).click();
  await expect(toast(page)).toContainText('2 seasons marked finished');
  await expect(page.getByRole('heading', { name: /All episodes watched/ })).toBeHidden();
  await expect(page.getByText('5 of 28 watched')).toBeVisible();
  expect(await season()).toMatchObject({ status: 'COMPLETED', finish_date: null });

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page)).toHaveText('2 seasons back in Watching');
  await expect(page.getByRole('button', { name: 'Mark all 2 finished' })).toBeVisible();
  expect(await season()).toMatchObject({ status: 'WATCHING' });
});
