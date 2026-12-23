import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, toast, type JournalType as Journal } from './support';

const axe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
};

async function finished(journal: Journal) {
  const show = await journal.show({
    title: 'Mushishi',
    genres: ['Mystery'],
    season: { status: 'COMPLETED', progress: 6, total: 6, rating: 7 },
  });
  await journal.patch(`/seasons/${show.season}/`, {
    notes: 'Leave things as they are.',
    expectation: 'I want something quiet.',
    start_date: '2024-01-02',
    finish_date: '2024-02-01',
  });
  return show;
}

test('an old lesson comes back once a day, and each answer keeps the first words', async ({ page, journal }) => {
  const show = await finished(journal);
  await page.goto('/');
  const card = page.locator('.lesson-card');
  await expect(card).toContainText('Leave things as they are.');
  await axe(page);
  await card.getByRole('button', { name: 'Reword it' }).click();
  const box = card.getByLabel('How would you put it now?');
  await expect(box).toHaveValue('Leave things as they are.');
  await box.fill('');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByRole('alert')).toBeVisible();
  await box.fill('Not everything needs fixing.');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('Reworded');
  await expect(card).toHaveCount(0);

  await page.goto(`/show/${show.id}`);
  const note = page.locator('.release-note');
  await expect(note.locator('.quote').first()).toHaveText('Leave things as they are.');
  await expect(note.getByText('Not everything needs fixing.')).toBeVisible();
  await axe(page);
  await note.getByRole('button', { name: /^Delete answer from/ }).click();
  await expect(note.getByText('Not everything needs fixing.')).toHaveCount(0);
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(note.getByText('Not everything needs fixing.')).toBeVisible();
});

test('starting a show asks for a letter, which opens at the end', async ({ page, journal }) => {
  const show = await journal.show({ title: 'Mushishi', season: { status: 'PLAN_TO_WATCH', total: 1 } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start watching' }).click();
  const letter = page.getByLabel('Why Mushishi, and why now?');
  await expect(letter).toBeVisible();
  await page.getByRole('button', { name: 'Give me a question' }).first().click();
  await expect(page.locator('.letter-prompt .question-text')).toContainText('?');
  const first = await page.locator('.letter-prompt .question-text').textContent();
  await page.getByRole('button', { name: 'Another question' }).click();
  await expect(page.locator('.letter-prompt .question-text')).not.toHaveText(first ?? '');
  await axe(page);
  await letter.fill('I want something quiet.');
  await expect(page.locator('.letter-prompt').getByRole('button', { name: /question/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Keep the letter' }).click();
  await expect(letter).toHaveCount(0);

  await page.goto(`/show/${show.id}`);
  await expect(page.getByText('Your letter to yourself opens when you finish.')).toBeVisible();
  await expect(page.getByText('I want something quiet.')).toHaveCount(0);

  await page.getByRole('button', { name: /Watch episode 1 with clock/ }).click();
  await page.getByRole('button', { name: 'Finish episode' }).click();
  await expect(page.getByText('You finished')).toBeVisible();
  await expect(page.locator('.letter')).toContainText('I want something quiet.');
  await axe(page);
});

test('then and now puts every pass side by side', async ({ page, journal }) => {
  const show = await finished(journal);
  for (const [rating, finish_date] of [
    [8, '2025-02-01'],
    [9, '2026-02-01'],
  ])
    await journal.post('/rewatches/', { target_type: 'season', target_id: show.season, rating, finish_date });
  await page.goto(`/show/${show.id}/rewatches`);
  await page.getByRole('button', { name: /^Then and now/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('7 → 9 after 2 rewatches');
  await expect(dialog.getByRole('listitem')).toHaveCount(3);
  await axe(page);
  await page.keyboard.press('Escape');
  await page.goto(`/show/${show.id}`);
  await expect(page.getByRole('button', { name: /^Then and now/ })).toBeVisible();
});

test('the curve shows each score, with gaps, a tooltip and a table', async ({ page, journal }) => {
  const show = await finished(journal);
  for (const [episode, rating] of [
    [1, 6],
    [2, 8],
    [5, 10],
  ])
    await journal.note(show.season, episode, `Thought ${episode}`, rating);
  await page.goto(`/show/${show.id}`);
  const curve = page.locator('.curve');
  await expect(curve.getByRole('img')).toHaveAccessibleName(/3 of 6 episodes/);
  await expect(curve.locator('.curve-plot polyline')).toHaveCount(1);
  await curve.getByRole('img').scrollIntoViewIfNeeded();
  const plot = await curve.getByRole('img').boundingBox();
  if (!plot) throw new Error('no plot');
  await page.mouse.move(plot.x + 40, plot.y + 60);
  await expect(curve.locator('.curve-tip')).toContainText('Thought 1');
  await curve.getByText('Scores as a table').click();
  await expect(curve.getByRole('row')).toHaveCount(4);
  await axe(page);
});
