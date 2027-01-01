import type { Page } from '@playwright/test';
import { expect, test } from './support';

/**
 * Screenshots of the main screens, compared with the saved ones in visual.e2e.ts-snapshots.
 * They depend on this machine's fonts, so they run here only: `npm run e2e:visual`.
 * After a deliberate change, look at the new pictures and save them: `npm run e2e:update-visual`.
 */

test.beforeEach(async ({ journal }) => {
  const frieren = await journal.show({
    title: 'Frieren',
    genres: ['Fantasy', 'Drama'],
    cover: 'cover-dawn.png',
    season: { progress: 9, total: 28, rating: 9 },
  });
  const mushishi = await journal.show({
    title: 'Mushishi',
    genres: ['Mystery'],
    cover: 'cover-sea.png',
    season: { status: 'COMPLETED', progress: 26, total: 26, rating: 10 },
  });
  const pingPong = await journal.show({
    title: 'Ping Pong the Animation',
    genres: ['Sports', 'Drama'],
    cover: 'cover-moss.png',
    season: { status: 'COMPLETED', progress: 11, total: 11, rating: 9 },
  });
  await journal.show({ title: 'Vinland Saga', genres: ['Drama'], season: { status: 'PLAN_TO_WATCH', total: 24 } });
  await journal.note(frieren.season, 1, 'Time passes, and she finally notices.', 9);
  const scene = await journal.moment({
    series: frieren.id,
    season: frieren.season,
    episode: 1,
    kind: 'SCENE',
    text: 'The field of flowers Himmel loved.',
    images: ['frame-field.png'],
  });
  await journal.moment({
    series: frieren.id,
    season: frieren.season,
    episode: 2,
    kind: 'LINE',
    text: 'It would be sad if you were alone.',
    characters: ['Himmel'],
  });
  await journal.moment({
    series: frieren.id,
    season: frieren.season,
    episode: 5,
    kind: 'CHARACTER',
    text: 'Keeps the promise for eighty years.',
    characters: ['Fern'],
  });
  for (const id of [mushishi.id, pingPong.id, frieren.id]) await journal.rank('anime', { type: 'series', id });
  await journal.rank('scene', { type: 'moment', id: scene.id });
});

async function shoot(page: Page, url: string, name: string, fullPage = true) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  // Lazy pictures: bring everything into view, then back to the top.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page).toHaveScreenshot(`${name}.png`, {
    // On phones the bottom bar is fixed, so a full-page picture would show it mid-page.
    fullPage,
    // Dates, the streak and the heatmap change every day.
    mask: [
      page.locator('time'),
      page.locator('a[href^="/me/recap/"]'),
      page.locator('.level-chip, .me-heatmap, .me-stat, .upnext-meta, .journal-month, .journal-meta, .progress'),
    ],
  });
}

const SCREENS = [
  ['/', 'watching'],
  ['/library', 'library'],
  ['/show/1', 'show'],
  ['/show/1/moments', 'show-moments'],
  ['/favorites', 'favorites'],
  ['/journal', 'journal'],
  ['/me', 'me'],
  ['/settings', 'settings'],
] as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme}, desktop`, () => {
    test.use({ colorScheme: scheme, viewport: { width: 1280, height: 860 } });
    for (const [url, name] of SCREENS) {
      test(name, async ({ page }) => shoot(page, url, `${name}-${scheme}`));
    }
  });
}

test.describe('light, phone', () => {
  test.use({ colorScheme: 'light', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  for (const [url, name] of SCREENS.slice(0, 5)) {
    test(name, async ({ page }) => shoot(page, url, `${name}-phone`, false));
  }
});
