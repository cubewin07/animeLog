import { expect, test, toast } from './support';

test('a deleted moment comes back with Undo', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren' });
  await journal.moment({
    series: show.id,
    season: show.season,
    episode: 1,
    kind: 'LINE',
    text: 'Hmm.',
    characters: ['Himmel'],
  });

  await page.goto(`/show/${show.id}/moments`);
  await page.getByRole('button', { name: /^Hmm\. Line · Himmel/ }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('button', { name: 'Delete' }).click();
  await editor.getByRole('button', { name: 'Yes, delete it' }).click();

  await expect(toast(page)).toContainText('Line deleted');
  await expect(page.getByRole('button', { name: /^Hmm\. Line · Himmel/ })).toHaveCount(0);
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page)).toHaveText('Line is back');
  await expect(page.getByRole('button', { name: /^Hmm\. Line · Himmel/ })).toBeVisible();
});

test('a deleted show comes back with ⌘Z, and its page opens again', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi', genres: ['Mystery'] });
  await journal.moment({ series: show.id, kind: 'SCENE', text: 'The river of light.' });
  await journal.rank('anime', { type: 'series', id: show.id });

  await page.goto(`/show/${show.id}`);
  await page.getByRole('button', { name: 'Edit show' }).click();
  await page.getByRole('button', { name: 'Delete show' }).click();
  await page.getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(toast(page)).toContainText('Mushishi deleted');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page).toHaveURL(new RegExp(`/show/${show.id}$`));
  await expect(page.getByRole('heading', { name: 'Mushishi', level: 1 })).toBeVisible();
  const ranking = await journal.get<{ entries: { target: { id: number } }[] }>('/rankings/anime/');
  expect(ranking.entries.map((e) => e.target.id)).toEqual([show.id]);
  const moments = await journal.get<unknown[]>(`/moments/?series=${show.id}`);
  expect(moments).toHaveLength(1);
});
