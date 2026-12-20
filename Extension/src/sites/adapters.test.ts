// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cleanAnikotoTitle } from "./anikoto";
import { detectPage } from "./index";

describe("site adapters", () => {
  it("extracts MyAnimeList id, anikoto id, active episode, and EN/JP titles", () => {
    document.title = "Watch The Café Terrace and Its Goddesses Season 2 Online with SUB/DUB - Anikoto";
    document.body.innerHTML = `
      <main id="watch-main" data-id="6273">
        <h1>Megami no Café Terrace 2nd Season</h1>
        <div id="w-episodes">
          <a data-mal="55749" data-num="1" href="?ep=1">1</a>
          <a data-mal="55749" data-num="5" class="active" href="?ep=5">5</a>
        </div>
      </main>
    `;

    const detected = detectPage(document, "https://anikoto.to/watch/cafe-terrace-season-2-mjzwu");
    expect(detected.adapter).toBe("anikoto");
    expect(detected.externalIds).toEqual([
      { provider: "myanimelist", value: "55749" },
      { provider: "anikoto", value: "6273" },
    ]);
    expect(detected.episode).toBe(5);
    expect(detected.seasonNumber).toBe(2);
    expect(detected.title).toBe("Megami no Café Terrace 2nd Season");
    expect(detected.altTitles).toContain("The Café Terrace and Its Goddesses Season 2");
  });

  it("handles an unloaded episode list (no data-mal yet) and preserves hyphenated titles", () => {
    document.title = "Watch Re:ZERO - Starting Life in Another World Episode 12 Anime Online | Anikoto";
    document.body.innerHTML = `<div id="watch-main" data-id="9001"></div>`;

    const detected = detectPage(document, "https://anikoto.bz/watch/re-zero");
    expect(detected.externalIds).toEqual([{ provider: "anikoto", value: "9001" }]);
    expect(detected.episode).toBe(12);
    expect(detected.title).toBe("Re:ZERO - Starting Life in Another World");
  });

  it("cleans diverse Anikoto title wrappers cleanly", () => {
    expect(cleanAnikotoTitle("Anime Solo Leveling Season 2 Watch Online Free - Anikoto")).toEqual({
      title: "Solo Leveling Season 2",
      episodeFromTitle: null,
    });
    expect(cleanAnikotoTitle("Watch Bleach: The Calamity Episode 3 Anime Online | Anikoto")).toEqual({
      title: "Bleach: The Calamity",
      episodeFromTitle: 3,
    });
  });

  it("falls back to generic JSON-LD and title patterns on other allowlisted sites", () => {
    document.title = "Frieren - S1E8";
    document.head.innerHTML = `
      <script type="application/ld+json">
        {"@type":"TVEpisode","episodeNumber":8,"partOfSeries":{"name":"Frieren: Beyond Journey's End"},"partOfSeason":{"seasonNumber":1}}
      </script>
    `;
    document.body.innerHTML = "";

    const detected = detectPage(document, "https://stream.example.com/watch/frieren");
    expect(detected.adapter).toBe("generic");
    expect(detected.externalIds).toEqual([]);
    expect(detected.title).toBe("Frieren: Beyond Journey's End");
    expect(detected.seasonNumber).toBe(1);
    expect(detected.episode).toBe(8);
  });
});
