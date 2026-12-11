import { expect, test, toast } from './support';

test('watch an episode: save a line with L, finish with a score and a thought', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 3, total: 28 } });

  await page.goto('/');
  await page.getByRole('button', { name: 'Watch episode 4' }).click();
  await expect(page).toHaveURL(/\/watch\/\d+$/);

  await page.keyboard.press('l');
  const editor = page.getByRole('dialog', { name: /New line · Frieren/ });
  await expect(editor).toBeVisible();
  await editor.getByRole('textbox', { name: 'The line' }).fill('It is the passage of time.');
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(toast(page)).toHaveText('Line saved');
  await expect(page.getByRole('button', { name: /^It is the passage of time\. Line/ })).toBeVisible();

  await page.getByRole('button', { name: 'Finish episode' }).click();
  await page
    .getByRole('group', { name: 'Episode score, 1 to 10' })
    .getByRole('button', { name: '9', exact: true })
    .click();
  await page.getByLabel('One thought about this episode').fill('Quiet and sad.');
  await page.getByRole('button', { name: /^Save episode/ }).click();

  await expect.poll(async () => (await journal.get<{ progress: number }>(`/seasons/${show.season}/`)).progress).toBe(4);
  await page.goto('/notes');
  await expect(page.getByText('Quiet and sad.')).toBeVisible();
});

test('close an episode without saving keeps the progress', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi', season: { progress: 1, total: 26 } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Watch episode 2' }).click();
  await page.getByRole('button', { name: 'Close without saving' }).click();
  await page.getByRole('button', { name: /^Yes/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(toast(page)).toHaveText('Episode closed without saving');
  expect((await journal.get<{ progress: number }>(`/seasons/${show.season}/`)).progress).toBe(1);
});
