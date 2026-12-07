import { expect, test } from './support';

test('the Library shows every show as a cover with its name', async ({ page, journal }) => {
  await journal.show({
    title: 'Frieren',
    genres: ['Fantasy'],
    cover: 'cover-dawn.png',
    season: { progress: 3, total: 28 },
  });
  await journal.show({
    title: 'Mushishi',
    genres: ['Slice of life'],
    season: { status: 'COMPLETED', progress: 26, total: 26 },
  });

  await page.goto('/library');
  await expect(page.getByRole('link', { name: /Frieren/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Mushishi/ })).toBeVisible();
  // The cover is a sized local file once it scrolls into view; the show without one says its name.
  await expect(page.getByRole('img', { name: 'Frieren cover' })).toHaveCSS('background-image', /e2e-media/);
});
