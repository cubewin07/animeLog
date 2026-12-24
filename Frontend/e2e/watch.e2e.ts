import { expect, test, toast } from './support';

test('watch an episode: save a line with L, finish in the bar with a score and a thought', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 3, total: 28 } });

  await page.goto('/');
  await page.getByRole('button', { name: 'Watch episode 4 with clock' }).click();
  await expect(page).toHaveURL(/\/watch\/\d+$/);

  await page.keyboard.press('l');
  const editor = page.getByRole('dialog', { name: /New line · Frieren/ });
  await expect(editor).toBeVisible();
  await editor.getByRole('textbox', { name: 'The line' }).fill('It is the passage of time.');
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(toast(page)).toHaveText('Line saved');
  await expect(page.getByRole('button', { name: /^It is the passage of time\. Line/ })).toBeVisible();

  await page.getByRole('button', { name: 'Finish episode' }).click();
  const bar = page.getByRole('region', { name: 'Episode 4 logged' });
  await expect(bar).toBeVisible();

  const nine = bar.getByRole('group', { name: 'Score' }).getByRole('button', { name: '9', exact: true });
  await nine.click();
  await expect(nine).toHaveAttribute('aria-pressed', 'true');

  const thought = bar.getByLabel('One thought (optional)');
  await thought.fill('Quiet and sad.');
  await thought.press('Enter');
  await expect(bar.getByRole('status')).toHaveText('Saved');

  await expect.poll(async () => (await journal.get<{ progress: number }>(`/seasons/${show.season}/`)).progress).toBe(4);
  await page.goto('/journal');
  await expect(page.getByText('Quiet and sad.')).toBeVisible();
});

test('finishing the last episode opens the finale', async ({ page, journal }) => {
  await journal.show({ title: 'Ping Pong', season: { progress: 10, total: 11 } });

  await page.goto('/');
  await page.getByRole('button', { name: 'Watch episode 11 with clock' }).click();
  await expect(page).toHaveURL(/\/watch\/\d+$/);

  await page.getByRole('button', { name: 'Finish episode' }).click();
  await expect(page.getByText('You finished', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ping Pong', level: 1 })).toBeVisible();

  // Without a share sheet the card downloads as a PNG, then the show page opens.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  await page.getByRole('button', { name: '9', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save and make a share card' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  await expect(page.getByRole('heading', { name: 'Ping Pong', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/show\/\d+/);
});

test('close an episode without saving keeps the progress', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi', season: { progress: 1, total: 26 } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Watch episode 2 with clock' }).click();
  await page.getByRole('button', { name: 'Close without saving' }).click();
  await page.getByRole('button', { name: /^Yes/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(toast(page)).toHaveText('Episode closed without saving');
  expect((await journal.get<{ progress: number }>(`/seasons/${show.season}/`)).progress).toBe(1);
});
