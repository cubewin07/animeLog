import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, type JournalType as Journal } from './support';

/** A small journal with something on every screen. */
async function fill(journal: Journal) {
  const frieren = await journal.show({
    title: 'Frieren',
    genres: ['Fantasy'],
    cover: 'cover-dawn.png',
    season: { progress: 3, total: 28 },
  });
  const mushishi = await journal.show({
    title: 'Mushishi',
    genres: ['Mystery'],
    cover: 'cover-sea.png',
    season: { status: 'COMPLETED', progress: 26, total: 26, rating: 9 },
  });
  await journal.note(frieren.season, 1, 'Time passes.', 9);
  const scene = await journal.moment({
    series: frieren.id,
    season: frieren.season,
    episode: 1,
    kind: 'SCENE',
    text: 'The flower field.',
    images: ['frame-field.png'],
  });
  await journal.moment({
    series: frieren.id,
    season: frieren.season,
    episode: 2,
    kind: 'LINE',
    text: 'Hmm.',
    characters: ['Himmel'],
  });
  await journal.rank('anime', { type: 'series', id: mushishi.id });
  await journal.rank('scene', { type: 'moment', id: scene.id });
  await journal.post('/rewatches/', {
    target_type: 'season',
    target_id: mushishi.season,
    rating: 10,
    notes: 'Quieter the second time.',
  });
  // Enough for the episode curve, a returning lesson and a sealed letter
  await journal.note(frieren.season, 2, 'The song again.', 7);
  await journal.patch(`/seasons/${frieren.season}/`, { expectation: 'Something quiet.' });
  await journal.patch(`/seasons/${mushishi.season}/`, {
    notes: 'Leave things be.',
    context: 'Rain all week.',
    start_date: '2024-01-02',
    finish_date: '2024-02-01',
  });
  const [himmel] = await journal.get<{ id: number }[]>(`/characters/?series=${frieren.id}`);
  return { frieren, mushishi, himmel };
}

async function check(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const found = results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes
      .slice(0, 3)
      .map((n) => `${n.target.join(' ')}: ${(n.failureSummary ?? '').split('\n').slice(1).join(' ').trim()}`),
  }));
  expect.soft(found, `${url}`).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('every screen passes axe (WCAG 2.2 AA)', async ({ page, journal }) => {
      const { frieren, mushishi, himmel } = await fill(journal);
      for (const url of [
        '/',
        '/library',
        `/show/${frieren.id}`,
        `/show/${frieren.id}/episodes`,
        `/show/${frieren.id}/moments`,
        `/show/${frieren.id}/gallery`,
        `/show/${mushishi.id}/rewatches`,
        '/characters',
        `/character/${himmel.id}`,
        '/gallery',
        '/favorites',
        '/favorites/scenes',
        '/journal',
        '/me',
        `/me/recap/${new Date().getFullYear()}`,
        '/settings',
        '/settings/find-art',
      ]) {
        await check(page, url);
      }
    });
  });
}

test('dialogs pass axe and keep focus inside', async ({ page, journal }) => {
  const { frieren } = await fill(journal);
  await page.goto(`/show/${frieren.id}/moments`);
  await page.getByRole('button', { name: /^Hmm\. Line · Himmel/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const results = await new AxeBuilder({ page }).include('dialog[open]').analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);

  // Tab never reaches the page behind the dialog. (A native modal may hand focus to the
  // browser's own toolbar after the last button; that shows here as <body>.)
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      return el === document.body ? 'browser' : el?.closest('dialog') ? 'dialog' : el?.outerHTML.slice(0, 80);
    });
    expect(['dialog', 'browser']).toContain(where);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /^Hmm\. Line · Himmel/ })).toBeFocused();
});

test('search works from the keyboard', async ({ page, journal }) => {
  const { frieren } = await fill(journal);
  await page.goto('/library');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: /Search/ });
  await expect(search).toBeFocused();
  await search.pressSequentially('frier');
  await expect(page.getByRole('option').first()).toContainText('Open Frieren');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/show/${frieren.id}`));
});

test('search opens as a centred dialog; Esc clears it, then closes it', async ({ page, journal }) => {
  await fill(journal);
  await page.goto('/library');
  const trigger = page.getByRole('button', { name: /Search shows/ });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Search and actions' });
  await expect(dialog).toBeVisible();
  // With nothing typed it offers the show's actions and the places.
  await expect(dialog.getByRole('option', { name: /Go to Journal/ })).toBeVisible();
  const box = await dialog.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(Math.abs((box?.x ?? 0) * 2 + (box?.width ?? 0) - width)).toBeLessThan(4);
  const results = await new AxeBuilder({ page }).include('dialog[open]').analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);

  const search = page.getByRole('combobox', { name: /Search/ });
  await search.pressSequentially('mushi');
  await expect(dialog.getByRole('option').first()).toContainText('Mushishi');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
