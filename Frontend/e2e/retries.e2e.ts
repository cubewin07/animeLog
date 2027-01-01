import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './support';

const FRAME = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'frame-field.png');

test('typing in the Journal search with a pause keeps every character', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 2, total: 28 } });
  await journal.note(show.season, 1, 'The quiet road north.');
  await journal.note(show.season, 2, 'Something else.');

  await page.goto('/journal');
  const box = page.getByRole('searchbox', { name: /journal|words/i });
  await box.pressSequentially('quiet ');
  await expect(page).toHaveURL(/q=quiet$/);
  await expect(page.getByText('Something else.')).toBeHidden();
  await box.pressSequentially('road');
  await expect(box).toHaveValue('quiet road');
  await expect(page).toHaveURL(/q=quiet(\+|%20)road$/);

  // Something else changing the URL still changes the box.
  await page.goto('/journal?q=else');
  await expect(box).toHaveValue('else');
});

test('pressing ⌘Enter twice saves one moment', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 1, total: 28 } });
  await page.route('**/api/moments/', async (route) => {
    if (route.request().method() === 'POST') await new Promise((done) => setTimeout(done, 300));
    await route.continue();
  });
  await page.goto(`/show/${show.id}`);
  await expect(page.getByRole('heading', { name: 'Frieren', level: 1 })).toBeVisible();
  await page.keyboard.press('s');
  const text = page.getByLabel('What happens');
  await text.fill('The flower field.');
  await text.press('Control+Enter');
  await text.press('Control+Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await journal.get<unknown[]>('/moments/')).toHaveLength(1);
});

test('a new character whose images failed is finished on the next try, not added twice', async ({ page, journal }) => {
  await journal.show({ title: 'Frieren' });
  let fail = true;
  await page.route('**/api/gallery/', (route) => {
    if (route.request().method() !== 'POST' || !fail) return route.continue();
    fail = false;
    return route.fulfill({ status: 502, json: { detail: 'Storage is down' } });
  });
  await page.goto('/characters');
  await page.getByRole('button', { name: '+ Add a character' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New character' });
  await dialog.getByLabel('Name').fill('Himmel');
  await dialog.getByRole('combobox', { name: 'Show' }).click();
  await dialog.getByRole('option', { name: 'Frieren' }).click();
  await dialog.locator('input[type=file]').setInputFiles(FRAME);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Himmel', level: 1 })).toBeVisible();
  expect(await journal.get<unknown[]>('/characters/')).toHaveLength(1);
});

test('the Library box follows the address when a link clears it', async ({ page, journal }) => {
  await journal.show({ title: 'Frieren' });
  await journal.show({ title: 'Mushishi' });
  await page.goto('/library');
  const box = page.getByRole('searchbox');
  await box.pressSequentially('mushi');
  await expect(page).toHaveURL(/q=mushi$/);
  await expect(page.locator('.show-card')).toHaveCount(1);

  await page.getByRole('link', { name: 'Library', exact: true }).first().click();
  await expect(box).toHaveValue('');
  await expect(page.locator('.show-card')).toHaveCount(2);
  await page.waitForTimeout(400); // Longer than the box waits before it writes the address.
  await expect(page).toHaveURL(/library$/);
});
