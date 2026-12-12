import { expect, test, toast } from './support';

/** Things the old app let you fix after the fact, kept in the redesign. */

test('edit a character’s name and why they matter', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren' });
  const himmel = await journal.post<{ id: number }>('/characters/', { series: show.id, name: 'Himel', why: 'Statues.' });

  await page.goto(`/character/${himmel.id}`);
  await page.getByRole('button', { name: 'Edit character' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Himmel the Hero');
  await dialog.getByLabel('Why they matter').fill('He made sure she would never be alone.');
  await dialog.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Himmel the Hero');
  await expect(page.getByText('He made sure she would never be alone.')).toBeVisible();
});

test('a deleted character comes back with Undo', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren' });
  const himmel = await journal.post<{ id: number }>('/characters/', { series: show.id, name: 'Himmel' });

  await page.goto(`/character/${himmel.id}`);
  await page.getByRole('button', { name: 'Edit character' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Delete character' }).click();
  await dialog.getByRole('button', { name: 'Yes, delete it' }).click();

  await expect(toast(page)).toContainText('Himmel deleted');
  await expect(page).toHaveURL(/\/characters$/);
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page)).toHaveText('Himmel is back');
  await expect(page).toHaveURL(new RegExp(`/character/${himmel.id}$`));
});

test('write an episode thought from its episode', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { total: 28, progress: 3 } });

  await page.goto(`/show/${show.id}/episodes`);
  await page.getByRole('button', { name: /^Episode 2\b/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Write a thought' }).click();
  await dialog.getByLabel('Your thought on episode 2').fill('The ring, and the flower field.');
  await dialog.getByRole('button', { name: 'Save thought' }).click();

  await expect(dialog.getByText('The ring, and the flower field.')).toBeVisible();
  await expect(toast(page)).toContainText('Thought saved');
});

test('edit an episode thought, then delete it and Undo', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { total: 28, progress: 3 } });
  await journal.note(show.season, 1, 'Slow start.');

  await page.goto(`/show/${show.id}/episodes`);
  await page.getByRole('button', { name: /^Episode 1\b/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Edit thought' }).click();
  await dialog.getByLabel('Your thought on episode 1').fill('A quiet start that pays off.');
  await dialog.getByRole('button', { name: 'Save thought' }).click();
  await expect(dialog.getByText('A quiet start that pays off.')).toBeVisible();

  await dialog.getByRole('button', { name: 'Edit thought' }).click();
  await dialog.getByRole('button', { name: 'Delete thought' }).click();
  // The dialog stays open, so Undo is offered right where the thought was.
  await expect(dialog.getByText('Thought deleted.')).toBeVisible();
  await expect(dialog.getByText('A quiet start that pays off.')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page)).toHaveText('Thought on episode 1 is back');
  await expect(dialog.getByText('A quiet start that pays off.')).toBeVisible();
});

test('episode tiles show the thought, and which episode is next', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { total: 28, progress: 3 } });
  await journal.note(show.season, 2, 'The ring, and the flower field.', 9);

  await page.goto(`/show/${show.id}/episodes`);
  const two = page.getByRole('button', { name: /^Episode 2\b/ });
  await expect(two).toContainText('The ring, and the flower field.');
  await expect(two).toContainText('9');
  await expect(page.getByRole('button', { name: /^Episode 4\b/ })).toContainText('Up next');
  await expect(page.getByRole('button', { name: /^Episode 5\b/ })).not.toContainText('Up next');
});

test('the Watching card says how far you are and shows your last thought', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { total: 28, progress: 17 } });
  await journal.note(show.season, 8, 'Aura, held for centuries.', 9);

  await page.goto('/');
  const card = page.getByRole('article', { name: 'Frieren' });
  await expect(card).toContainText('17 of 28 watched');
  await expect(card).toContainText('Your last thought · episode 8');
  await expect(card).toContainText('Aura, held for centuries.');
});

test('Me shows a year of activity on a wide screen, half a year on a phone', async ({ page }) => {
  await page.goto('/me');
  await expect(page.getByRole('heading', { name: 'Last 52 weeks' })).toBeVisible();
  await expect(page.locator('.me-heatmap .me-cell')).toHaveCount(52 * 7);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Last 26 weeks' })).toBeVisible();
  await expect(page.locator('.me-heatmap .me-cell')).toHaveCount(26 * 7);
});

test('deleting an image warns first, says what uses it, and removes it for good', async ({ page, journal }) => {
  await journal.show({ title: 'Mushishi', cover: 'cover-sea.png' });

  await page.goto('/gallery');
  await page.getByRole('button', { name: /^cover-sea/ }).click();
  const viewer = page.getByRole('dialog');
  await viewer.getByRole('button', { name: 'Delete image' }).click();

  const warning = viewer.getByRole('alert');
  await expect(warning).toContainText('the cover of Mushishi');
  await expect(warning).toContainText('can’t be undone');
  await viewer.getByRole('button', { name: 'Keep it' }).click();
  await expect(warning).toBeHidden();

  await viewer.getByRole('button', { name: 'Delete image' }).click();
  await viewer.getByRole('button', { name: 'Yes, delete it for good' }).click();
  await expect(page.locator('.toast')).toContainText('Image deleted');
  await expect(viewer).toBeHidden();
  await expect(page.getByRole('button', { name: /^cover-sea/ })).toHaveCount(0);
});
