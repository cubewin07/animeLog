import { expect, test, toast } from './support';

test('add a show from a MyAnimeList result, then finish its season', async ({ page, journal }) => {
  // MyAnimeList isn't reached in tests: the search and the cover copy answer with what they would.
  const coverId = await journal.image('cover-sea.png');
  await page.route('**/api/lookup/**', (route) =>
    route.fulfill({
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
            studios: ['Artland'],
            genres: ['Mystery', 'Slice of Life'],
            cover_url: 'https://cdn.myanimelist.net/images/anime/2/73862.jpg',
          },
        ],
      },
    })
  );
  await page.route('**/api/images/import-url/', (route) => route.fulfill({ json: { id: coverId, url: null } }));

  await page.goto('/library');
  await page.getByRole('button', { name: '+ Add a show' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a show' });
  await dialog.getByRole('searchbox').or(dialog.getByRole('textbox').first()).fill('mushishi');
  await dialog.getByRole('button', { name: 'Search' }).click();
  await dialog.getByRole('button', { name: /Mushishi.*Use this/ }).click();
  await expect(dialog.getByText('From MyAnimeList: Mushishi')).toBeVisible();
  await dialog.getByRole('button', { name: 'Plan to watch' }).click();
  await expect(dialog.getByRole('button', { name: 'Plan to watch' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Add Mushishi' }).click();
  await expect(toast(page)).toHaveText('Mushishi added');

  // Adding a show opens its page.
  await expect(page.getByRole('heading', { name: 'Mushishi', level: 1 })).toBeVisible();
  await expect(page.getByText('Mystery · Slice of Life')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Season 1' }).click();
  const season = page.getByRole('dialog');
  await season.getByRole('combobox', { name: 'Status' }).click();
  await season.getByRole('option', { name: 'Finished' }).click();
  await season.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(toast(page)).toContainText('saved');

  const [show] =
    await journal.get<{ seasons: { progress: number; total_episodes: number; status: string }[] }[]>('/series/');
  expect(show.seasons[0]).toMatchObject({ status: 'COMPLETED', progress: 26, total_episodes: 26 });
});

test('old addresses open the new pages', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren' });
  await page.goto(`/anime/${show.id}`);
  await expect(page).toHaveURL(new RegExp(`/show/${show.id}$`));
  await page.goto('/notes');
  await expect(page).toHaveURL(/\/journal$/);
});
