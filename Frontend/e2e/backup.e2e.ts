import { readFile } from 'node:fs/promises';
import { expect, test } from './support';

test('download a backup, empty the journal, and bring it all back', async ({ page, journal }) => {
  const frieren = await journal.show({ title: 'Frieren', genres: ['Fantasy'], season: { progress: 2, total: 28 } });
  const mushishi = await journal.show({ title: 'Mushishi' });
  await journal.note(frieren.season, 1, 'Time passes.', 9);
  const line = await journal.moment({
    series: frieren.id,
    season: frieren.season,
    episode: 1,
    kind: 'LINE',
    text: 'Hmm.',
    characters: ['Himmel'],
  });
  await journal.rank('anime', { type: 'series', id: mushishi.id });
  await journal.rank('anime', { type: 'series', id: frieren.id });
  await journal.rank('line', { type: 'moment', id: line.id });
  await journal.post('/rank-lists/', { name: 'Comfort', kind: 'anime' });

  await page.goto('/settings');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup (JSON)' }).click();
  const file = await (await downloading).path();
  const backup = JSON.parse(await readFile(file, 'utf8'));
  expect(backup.version).toBe('2.0');
  expect(backup.moments).toHaveLength(1);

  await journal.reset();
  await page.reload();
  await page.locator('#settings-import').setInputFiles(file);
  await expect(page.getByRole('status').filter({ hasText: 'Added' })).toHaveText(
    "Added 2 new shows, 1 new character, 1 episode note, 1 moment, 1 list. Ranked 3 items that weren't ranked here yet."
  );

  await page.goto('/favorites');
  await expect
    .poll(() => page.locator('.ranking .rank-row .rank-text b').allTextContents())
    .toEqual(['Mushishi', 'Frieren']);
  await page.goto('/journal');
  await expect(page.getByText('Time passes.')).toBeVisible();
});
