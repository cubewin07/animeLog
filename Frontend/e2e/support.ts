import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';

/** The tests' own Django (playwright.config.ts), reached directly to set up data quickly. */
const API = `http://127.0.0.1:${process.env.ANIMELOG_E2E_API_PORT ?? 8010}/api`;
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

type Status = 'WATCHING' | 'COMPLETED' | 'ON_HOLD' | 'DROPPED' | 'PLAN_TO_WATCH';
type Target = { type: 'series' | 'season' | 'movie' | 'moment' | 'character'; id: number };

export interface SeasonInput {
  number?: number;
  title?: string;
  total?: number;
  progress?: number;
  status?: Status;
  rating?: number;
}

export interface ShowInput {
  title: string;
  genres?: string[];
  cover?: string;
  season?: SeasonInput;
}

/** Sets up a journal through the API, the way the app itself would. */
export class Journal {
  private genreIds = new Map<string, number>();

  constructor(private readonly request: APIRequestContext) {}

  private async send<T>(method: 'post' | 'patch' | 'delete', url: string, data?: unknown): Promise<T> {
    const response = await this.request[method](`${API}${url}`, { data });
    expect(response.ok(), `${method.toUpperCase()} ${url}: ${await response.text()}`).toBeTruthy();
    return (response.status() === 204 ? undefined : await response.json()) as T;
  }

  post = <T = { id: number }>(url: string, data?: unknown) => this.send<T>('post', url, data);
  patch = <T = { id: number }>(url: string, data?: unknown) => this.send<T>('patch', url, data);

  async get<T>(url: string): Promise<T> {
    const response = await this.request.get(`${API}${url}`);
    expect(response.ok()).toBeTruthy();
    return (await response.json()) as T;
  }

  /** Empties the journal and its images (config/e2e_urls.py). */
  async reset() {
    await this.send('post', '/e2e/reset/');
    this.genreIds.clear();
  }

  async image(file: string): Promise<number> {
    const response = await this.request.post(`${API}/images/`, {
      multipart: {
        file: { name: file, mimeType: 'image/png', buffer: readFileSync(path.join(FIXTURES, file)) },
        title: file.replace(/\.png$/, ''),
      },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
    return ((await response.json()) as { id: number }).id;
  }

  async genre(name: string): Promise<number> {
    const known = this.genreIds.get(name);
    if (known) return known;
    const { id } = await this.post('/genres/', { name });
    this.genreIds.set(name, id);
    return id;
  }

  /** A show with one season. Returns the show's and the season's ids. */
  async show({ title, genres = [], cover, season = {} }: ShowInput) {
    const genreIds = [];
    for (const name of genres) genreIds.push(await this.genre(name));
    const number = season.number ?? 1;
    const created = await this.post<{ id: number; seasons: { id: number }[] }>('/series/', {
      title,
      genres: genreIds,
      cover_image: cover ? await this.image(cover) : null,
      initial_season: {
        title: season.title ?? `Season ${number}`,
        season_number: number,
        status: season.status ?? 'WATCHING',
        total_episodes: season.total ?? 12,
        progress: season.progress ?? 0,
        rating: season.rating ?? null,
      },
    });
    return { id: created.id, season: created.seasons[0].id };
  }

  async moment(input: {
    series: number;
    season?: number;
    episode?: number;
    kind: 'SCENE' | 'LINE' | 'CHARACTER';
    text: string;
    why?: string;
    characters?: string[];
    images?: string[];
  }) {
    const imageIds = [];
    for (const file of input.images ?? []) imageIds.push(await this.image(file));
    return this.post('/moments/', {
      kind: input.kind,
      series: input.series,
      season: input.season ?? null,
      episode_number: input.episode ?? null,
      text: input.text,
      why: input.why ?? '',
      character_names: input.characters ?? [],
      image_ids: imageIds,
    });
  }

  async rank(kind: 'anime' | 'scene' | 'line' | 'character-moment' | 'character', target: Target) {
    await this.post(`/rankings/${kind}/place/`, { target });
  }

  async note(season: number, episode: number, note: string, rating?: number) {
    await this.post('/episode-notes/', { season, episode_number: episode, note, rating: rating ?? null });
  }
}

export const test = base.extend<{ journal: Journal }>({
  journal: async ({ request }, use) => {
    const journal = new Journal(request);
    await journal.reset();
    await use(journal);
  },
  page: async ({ page }, use) => {
    // Web fonts come from Google; without them every machine draws the same fallback, offline too.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
    await use(page);
  },
});

export { expect };
export type { Journal as JournalType };

/** The toast at the bottom of the screen. */
export const toast = (page: Page) => page.locator('.toast');
