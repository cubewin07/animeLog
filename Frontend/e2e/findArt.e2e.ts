import { expect, test } from './support';

test('Find art looks up a missing cover and sets it only when you choose it', async ({ page, journal }) => {
  // MyAnimeList isn't reached in tests: the lookup and the image copy answer with what they would.
  const coverId = await journal.image('cover-sea.png');
  const show = await journal.show({ title: 'Mushishi', season: { status: 'COMPLETED', progress: 26, total: 26 } });
  await journal.show({ title: 'Frieren', cover: 'cover-sea.png' });
  await page.route('**/api/lookup/**', (route) => {
    const type = new URL(route.request().url()).searchParams.get('type');
    if (type === 'character') return route.fulfill({ json: { results: [] } });
    return route.fulfill({
      json: {
        results: [
          {
            source_id: 457,
            title: 'Mushishi',
            japanese_title: '蟲師',
            romaji_title: 'Mushishi',
            media_type: 'season',
            format: 'TV',
            total_episodes: 26,
            total_minutes: null,
            score: 8.6,
            status: 'Finished Airing',
            synopsis: '',
            studios: [],
            genres: [],
            cover_url: 'https://cdn.myanimelist.net/images/anime/2/73862.jpg',
          },
        ],
      },
    });
  });
  // Block the real MyAnimeList image so the test stays offline.
  await page.route('https://cdn.myanimelist.net/**', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/images/import-url/', (route) => route.fulfill({ json: { id: coverId, url: null } }));

  await page.goto('/settings');
  await page.getByRole('link', { name: 'Find art' }).click();
  await expect(page.getByRole('heading', { name: 'Find art', level: 1 })).toBeVisible();
  // Only the show without a cover is listed.
  await expect(page.getByRole('listitem')).toHaveCount(1);

  await page.getByRole('button', { name: 'Look up 1' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Mushishi' });
  await expect(row.getByRole('button', { name: 'Use this' })).toBeVisible();

  // Nothing is set before you choose it.
  const before = await journal.get<{ cover_image: number | null }>(`/series/${show.id}/`);
  expect(before.cover_image).toBeNull();

  await row.getByRole('button', { name: 'Use this' }).click();
  await expect(row.getByText('Added')).toBeVisible();
  await expect
    .poll(async () => (await journal.get<{ cover_image: number | null }>(`/series/${show.id}/`)).cover_image)
    .toBe(coverId);
});
