import type { DetectedShow, ExternalIdCandidate } from "../shared/types";
import type { SiteAdapter } from "./types";

export const ANIKOTO_SELECTORS = {
  watchMain: "#watch-main",
  episodeLinks: "#w-episodes a",
  activeEpisode: "#w-episodes a.active, #w-episodes a[aria-current='page'], #w-episodes a[aria-current='true']",
  dTitle: "h1.d-title",
  altNames: "#w-info .names",
  headings: "h1, h2",
  ogTitle: 'meta[property="og:title"]',
};

const HOST_PATTERN = /^(?:[a-z0-9-]+\.)?anikoto\.[a-z0-9.-]+$/i;

function parsePositiveInt(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = String(raw).trim().match(/^(\d+)$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

export function cleanAnikotoTitle(raw: string): { title: string | null; episodeFromTitle: number | null } {
  let s = (raw || "").trim();
  if (!s) return { title: null, episodeFromTitle: null };

  // Strip site suffix first (supports "- Anikoto", "| Anikoto", "Online with SUB/DUB - Anikoto", etc.)
  s = s.replace(/\s*(?:[-|]\s*anikoto(?:\.[a-z0-9.-]+)?)\s*$/i, "").trim();
  s = s.replace(/\s+anime\s+online(?:\s+free)?$/i, "").trim();
  s = s.replace(/\s+watch\s+online(?:\s+free)?$/i, "").trim();
  s = s.replace(/\s+online(?:\s+with\s+sub\/dub|\s+free)?$/i, "").trim();

  // Strip leading "Watch " or "Anime "
  s = s.replace(/^(?:watch|anime)\s+/i, "").trim();

  let episodeFromTitle: number | null = null;
  const epMatch = s.match(/(?:\s+[-|]?\s*|\s+)(?:episode|ep\.?)\s*(\d+)\s*$/i);
  if (epMatch) {
    episodeFromTitle = parsePositiveInt(epMatch[1]);
    s = s.slice(0, epMatch.index).trim().replace(/[-|:]\s*$/, "").trim();
  }

  return { title: s || null, episodeFromTitle };
}

function readEpisodeFromUrl(url: URL): number | null {
  for (const key of ["ep", "episode"]) {
    const val = parsePositiveInt(url.searchParams.get(key));
    if (val !== null) return val;
  }
  const hashMatch = url.hash.match(/(?:ep|episode)[=/](\d+)/i);
  if (hashMatch) return parsePositiveInt(hashMatch[1]);
  const pathMatch = url.pathname.match(/\/ep-(\d+)(?:\/|$)/i);
  if (pathMatch) return parsePositiveInt(pathMatch[1]);
  return null;
}

function extractSeasonNumber(title: string | null): number | null {
  if (!title) return null;
  const m =
    title.match(/\bseason\s+(\d+)\b/i) ||
    title.match(/\b(\d+)(?:nd|rd|th)\s+season\b/i) ||
    title.match(/\bS(\d+)\b/);
  return m ? parsePositiveInt(m[1]) : null;
}

export const anikotoAdapter: SiteAdapter = {
  name: "anikoto",
  matches(url: URL): boolean {
    return HOST_PATTERN.test(url.hostname);
  },
  read(doc: Document, url: URL): DetectedShow {
    const externalIds: ExternalIdCandidate[] = [];

    // 1. MyAnimeList id from the rendered episode list (#w-episodes a[data-mal]).
    const activeLink = doc.querySelector<HTMLAnchorElement>(ANIKOTO_SELECTORS.activeEpisode);
    const firstMalLink = doc.querySelector<HTMLAnchorElement>(`${ANIKOTO_SELECTORS.episodeLinks}[data-mal]`);
    const malId = (activeLink?.getAttribute("data-mal") || firstMalLink?.getAttribute("data-mal") || "").trim();
    if (malId && /^\d+$/.test(malId)) {
      externalIds.push({ provider: "myanimelist", value: malId });
    }

    // 2. anikoto's own show id from #watch-main[data-id] (never the URL slug).
    const watchMain = doc.querySelector<HTMLElement>(ANIKOTO_SELECTORS.watchMain);
    const anikotoId = (watchMain?.getAttribute("data-id") || "").trim();
    if (anikotoId) {
      externalIds.push({ provider: "anikoto", value: anikotoId });
    }

    // Episode number: active episode link -> URL -> cleaned title.
    let episode: number | null =
      parsePositiveInt(activeLink?.getAttribute("data-num")) ??
      parsePositiveInt(activeLink?.getAttribute("data-number")) ??
      parsePositiveInt(activeLink?.textContent) ??
      readEpisodeFromUrl(url);

    const pageTitle = (doc.title || "").trim();
    const { title: cleanedPageTitle, episodeFromTitle } = cleanAnikotoTitle(pageTitle);
    if (episode === null && episodeFromTitle !== null) {
      episode = episodeFromTitle;
    }

    const dTitleEl = doc.querySelector<HTMLElement>(ANIKOTO_SELECTORS.dTitle);
    const dTitleText = (dTitleEl?.textContent || "").trim();
    const dTitleJp = (dTitleEl?.getAttribute("data-jp") || "").trim();

    const infoAltNames = Array.from(doc.querySelectorAll<HTMLElement>(ANIKOTO_SELECTORS.altNames))
      .flatMap((el) => (el.textContent || "").split(/[;,]/))
      .map((s) => s.trim())
      .filter(Boolean);

    const headings = Array.from(doc.querySelectorAll<HTMLElement>(ANIKOTO_SELECTORS.headings))
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean);
    const ogTitleRaw = doc.querySelector<HTMLMetaElement>(ANIKOTO_SELECTORS.ogTitle)?.content?.trim() || "";
    const ogCleaned = cleanAnikotoTitle(ogTitleRaw).title;

    const primaryTitle = dTitleText || headings[0] || cleanedPageTitle || ogCleaned || null;
    const altTitles = Array.from(
      new Set(
        [dTitleJp, ...infoAltNames, cleanedPageTitle, ogCleaned, ...headings].filter(
          (t): t is string => Boolean(t && t !== primaryTitle),
        ),
      ),
    );

    return {
      adapter: "anikoto",
      provider: "anikoto",
      externalIds,
      title: primaryTitle,
      altTitles,
      episode,
      seasonNumber: extractSeasonNumber(primaryTitle) ?? extractSeasonNumber(cleanedPageTitle),
      pageTitle,
      url: url.href,
    };
  },
};
