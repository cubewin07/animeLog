// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { detectPage } from "./index";

function makeDoc(html: string, title = ""): Document {
  const doc = document.implementation.createHTMLDocument(title);
  doc.body.innerHTML = html;
  return doc;
}

describe("anikoto adapter", () => {
  it("extracts MAL id first, anikoto id second, episode, d-title, romaji data-jp, and alternates", () => {
    const doc = makeDoc(
      `
      <div id="watch-main" data-id="6273">
        <h1 class="d-title" data-jp="Megami no Café Terrace 2nd Season">The Café Terrace and Its Goddesses Season 2</h1>
        <div id="w-info"><div class="names">Goddess Café Terrace 2nd Season; Cafe Terrace S2, Megami no Cafe</div></div>
        <div id="w-episodes">
          <a href="/ep-1" data-num="1" data-mal="55749">1</a>
          <a href="/ep-5" class="active" data-num="5" data-mal="55749">5</a>
        </div>
      </div>
      `,
      "Watch The Café Terrace and Its Goddesses Season 2 Online with SUB/DUB - Anikoto",
    );
    const detected = detectPage(doc, "https://anikoto.to/watch/cafe-terrace-season-2-mjzwu/ep-5");
    expect(detected.adapter).toBe("anikoto");
    expect(detected.externalIds).toEqual([
      { provider: "myanimelist", value: "55749" },
      { provider: "anikoto", value: "6273" },
    ]);
    expect(detected.episode).toBe(5);
    expect(detected.seasonNumber).toBe(2);
    expect(detected.title).toBe("The Café Terrace and Its Goddesses Season 2");
    expect(detected.altTitles).toContain("Megami no Café Terrace 2nd Season");
    expect(detected.altTitles).toContain("Goddess Café Terrace 2nd Season");
    expect(detected.altTitles).toContain("Cafe Terrace S2");
    expect(detected.altTitles).toContain("Megami no Cafe");
  });

  it("handles pages before the episode list AJAX has loaded", () => {
    const doc = makeDoc(
      `<div id="watch-main" data-id="8801"><h1 class="d-title">Black Clover Season 2</h1></div>`,
      "Anime Black Clover Season 2 Watch Online Free - Anikoto",
    );
    const detected = detectPage(doc, "https://anikoto.to/watch/black-clover-season-2/ep-5");
    expect(detected.externalIds).toEqual([{ provider: "anikoto", value: "8801" }]);
    expect(detected.episode).toBe(5);
    expect(detected.title).toBe("Black Clover Season 2");
  });

  it("preserves hyphens in show titles and never treats URL slug as an id", () => {
    const doc = makeDoc(
      `<div id="watch-main" data-id="9001"><h1>Bleach: Thousand-Year Blood War - The Calamity</h1></div>`,
      "Watch Bleach: Thousand-Year Blood War - The Calamity Episode 12 Anime Online | Anikoto",
    );
    const detected = detectPage(doc, "https://anikoto.to/watch/bleach-tybw-calamity");
    expect(detected.externalIds).toEqual([{ provider: "anikoto", value: "9001" }]);
    expect(detected.title).toBe("Bleach: Thousand-Year Blood War - The Calamity");
    expect(detected.episode).toBe(12);
  });
});

describe("generic adapter", () => {
  it("reads JSON-LD TVEpisode metadata when present", () => {
    const doc = makeDoc(
      `<script type="application/ld+json">${JSON.stringify({
        "@type": "TVEpisode",
        episodeNumber: 7,
        partOfSeason: { seasonNumber: 1 },
        partOfSeries: { name: "Frieren: Beyond Journey's End" },
      })}</script>`,
      "Frieren Episode 7",
    );
    const detected = detectPage(doc, "https://stream.example.com/watch/7");
    expect(detected.adapter).toBe("generic");
    expect(detected.externalIds).toEqual([]);
    expect(detected.title).toBe("Frieren: Beyond Journey's End");
    expect(detected.seasonNumber).toBe(1);
    expect(detected.episode).toBe(7);
  });

  it("parses SxE and Ep patterns without splitting bare hyphens", () => {
    const sxe = detectPage(makeDoc("", "Mob Psycho 100 S2E5"), "https://example.org/watch");
    expect(sxe.title).toBe("Mob Psycho 100");
    expect(sxe.seasonNumber).toBe(2);
    expect(sxe.episode).toBe(5);

    const ep = detectPage(
      makeDoc("", "Bleach: Thousand-Year Blood War - The Calamity Ep. 12"),
      "https://example.org/watch",
    );
    expect(ep.title).toBe("Bleach: Thousand-Year Blood War - The Calamity");
    expect(ep.episode).toBe(12);

    const plainHyphen = detectPage(
      makeDoc("", "Bleach: Thousand-Year Blood War - The Calamity"),
      "https://example.org/watch",
    );
    expect(plainHyphen.title).toBe("Bleach: Thousand-Year Blood War - The Calamity");
    expect(plainHyphen.episode).toBeNull();
  });
});
