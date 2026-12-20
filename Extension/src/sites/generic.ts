import type { DetectedShow } from "../shared/types";
import type { SiteAdapter } from "./types";

function parseJsonLd(doc: Document): { title: string | null; episode: number | null; seasonNumber: number | null } {
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  for (const script of scripts) {
    try {
      const parsed = JSON.parse(script.textContent || "");
      const entries = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of entries) {
        if (!item || typeof item !== "object") continue;
        const type = String(item["@type"] || "");
        if (/Episode/i.test(type)) {
          const title =
            (typeof item.partOfSeries?.name === "string" && item.partOfSeries.name.trim()) ||
            (typeof item.name === "string" && item.name.trim()) ||
            null;
          const ep = Number(item.episodeNumber);
          const season = Number(item.partOfSeason?.seasonNumber);
          return {
            title,
            episode: Number.isInteger(ep) && ep >= 1 ? ep : null,
            seasonNumber: Number.isInteger(season) && season >= 1 ? season : null,
          };
        }
      }
    } catch {
      // Ignore invalid JSON-LD blocks.
    }
  }
  return { title: null, episode: null, seasonNumber: null };
}

function parseTitlePattern(raw: string): { title: string | null; episode: number | null; seasonNumber: number | null } {
  const s = (raw || "").trim();
  if (!s) return { title: null, episode: null, seasonNumber: null };

  // Match "Title S2E5" or "Title - S02E05"
  const sxe = s.match(/^(.+?)\s*[-|:]?\s*S(\d+)\s*E(\d+)\b/i);
  if (sxe) {
    return {
      title: sxe[1].trim(),
      seasonNumber: Number(sxe[2]) || null,
      episode: Number(sxe[3]) || null,
    };
  }

  // Match "Title - Episode 5", "Title Ep. 5", "Title Episode 12" (never splits bare " - ")
  const ep = s.match(/^(.+?)\s*(?:[-|:]\s*)?(?:episode|ep\.?)\s*(\d+)\b/i);
  if (ep) {
    return {
      title: ep[1].trim().replace(/[-|:]\s*$/, "").trim(),
      seasonNumber: null,
      episode: Number(ep[2]) || null,
    };
  }

  return { title: s, episode: null, seasonNumber: null };
}

export const genericAdapter: SiteAdapter = {
  name: "generic",
  matches(): boolean {
    return true;
  },
  read(doc: Document, url: URL): DetectedShow {
    const pageTitle = (doc.title || "").trim();
    const ogTitle = doc.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content?.trim() || "";
    const ld = parseJsonLd(doc);
    const parsedOg = parseTitlePattern(ogTitle);
    const parsedDoc = parseTitlePattern(pageTitle);

    const title = ld.title || parsedOg.title || parsedDoc.title || null;
    const episode = ld.episode ?? parsedOg.episode ?? parsedDoc.episode;
    const seasonNumber = ld.seasonNumber ?? parsedOg.seasonNumber ?? parsedDoc.seasonNumber;
    const altTitles = Array.from(
      new Set([parsedOg.title, parsedDoc.title].filter((t): t is string => Boolean(t && t !== title))),
    );

    return {
      adapter: "generic",
      provider: url.hostname.toLowerCase(),
      externalIds: [],
      title,
      altTitles,
      episode,
      seasonNumber,
      pageTitle,
      url: url.href,
    };
  },
};
