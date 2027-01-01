import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './support';

test('a show suggests the ones most like it from your library', async ({ page, journal }) => {
  const gate = await journal.show({ title: 'Steins;Gate', genres: ['Sci-Fi', 'Psychological', 'Drama'] });
  const night = await journal.show({
    title: 'Fool Night',
    genres: ['Sci-Fi', 'Psychological'],
    cover: 'cover-dawn.png',
  });
  await journal.show({ title: 'The Laid-Off Cheat-Granting Mage Enjoys a Second Lease on Life', genres: ['Drama'] });
  await journal.show({ title: 'Orange', genres: ['Drama'], season: { status: 'PLAN_TO_WATCH' } });
  await journal.show({ title: 'Minami-ke', genres: ['Comedy'] });

  await page.goto(`/show/${gate.id}`);
  const section = page.getByRole('region', { name: 'Similar series' });
  const items = section.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Fool Night');
  await expect(items.nth(0)).toContainText('Psychological, Sci-Fi');
  await expect(items.nth(1)).toContainText('The Laid-Off Cheat-Granting Mage');
  const { violations } = await new AxeBuilder({ page }).include('.similar').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await section.getByRole('link', { name: /Fool Night/ }).click();
  await expect(page).toHaveURL(new RegExp(`/show/${night.id}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Fool Night' })).toBeVisible();
});

test('a show without genres asks for them, then finds its matches', async ({ page, journal }) => {
  const bare = await journal.show({ title: 'Ping Pong' });
  await journal.show({ title: 'Blue Box', genres: ['Sports'] });
  await page.goto(`/show/${bare.id}`);
  const section = page.getByRole('region', { name: 'Similar series' });
  await section.getByRole('button', { name: 'Add genres to Ping Pong' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit Ping Pong' });
  await dialog.getByRole('combobox', { name: 'Genres' }).fill('Sports');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(section.getByRole('listitem')).toContainText('Blue Box');
});

test('a show with nothing in common with your library says so', async ({ page, journal }) => {
  const alone = await journal.show({ title: 'Monster', genres: ['Thriller'] });
  await journal.show({ title: 'Minami-ke', genres: ['Comedy'] });
  await page.goto(`/show/${alone.id}`);
  await expect(page.getByRole('region', { name: 'Similar series' })).toContainText(
    'Nothing else you’ve watched shares its genres yet.'
  );
});
