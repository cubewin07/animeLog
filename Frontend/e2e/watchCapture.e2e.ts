import { expect, test } from './support';

test('Settings → Connected apps: create, show once, and revoke a client token', async ({ page }) => {
  await page.goto('/settings');
  await page.getByLabel('Token name').fill('Dia extension');
  await page.getByRole('button', { name: 'Create token' }).click();

  const reveal = page.getByRole('status').filter({ hasText: 'Copy this token now' });
  await expect(reveal).toBeVisible();
  const rawToken = (await reveal.locator('code').textContent())?.trim() ?? '';
  expect(rawToken.startsWith('al_')).toBe(true);

  await page.reload();
  await expect(page.locator('.token-info strong', { hasText: 'Dia extension' })).toBeVisible();
  await expect(page.getByText(rawToken)).toHaveCount(0);
  await expect(page.getByText(`${rawToken.slice(0, 8)}…`)).toBeVisible();

  await page.getByRole('button', { name: 'Revoke Dia extension' }).click();
  await expect(page.getByText('Revoked')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Revoke Dia extension' })).toHaveCount(0);
});

test('Show page → Linked sites unlink with undo and Moment provenance caption', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren', season: { progress: 5, total: 28 } });
  await journal.post('/external-ids/', {
    provider: 'myanimelist',
    value: '52991',
    series: show.id,
    season: show.season,
  });
  await journal.post('/moments/', {
    kind: 'LINE',
    series: show.id,
    season: show.season,
    episode_number: 5,
    timestamp_seconds: 754,
    text: 'Beyond journey end.',
    source: 'EXTENSION',
    source_meta: { provider: 'anikoto' },
  });

  await page.goto(`/show/${show.id}`);
  await expect(page.getByText('from anikoto · 12:34')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Linked sites' })).toBeVisible();
  const row = page.locator('.linked-site-row').first();
  await expect(row).toContainText('myanimelist');
  await expect(row).toContainText('52991');

  await page.getByRole('button', { name: 'Unlink myanimelist 52991' }).click();
  await expect(page.getByRole('heading', { name: 'Linked sites' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Linked sites' })).toBeVisible();
  await expect(page.locator('.linked-site-row').first()).toContainText('52991');
});

test('a show page still opens when its linked sites fail to load', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Frieren' });
  await page.route('**/api/external-ids/**', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Linked sites are unavailable.' } })
  );

  await page.goto(`/show/${show.id}`);
  await expect(page.getByRole('alert')).toHaveText('Linked sites are unavailable.');
  await expect(page.getByRole('heading', { name: 'Frieren', level: 1 })).toBeVisible();
});
