import { describe, expect, it } from "vitest";
import { DEFAULT_ALLOWLIST } from "../shared/settings";
import { compileAllowlistPattern, isUrlAllowed } from "./allowlist";

describe("allowlist matching", () => {
  it("matches default anikoto wildcard across TLDs and subdomains", () => {
    expect(isUrlAllowed("https://anikoto.to/watch/frieren-ep-5", DEFAULT_ALLOWLIST)).toBe(true);
    expect(isUrlAllowed("https://anikoto.bz/watch/black-clover", DEFAULT_ALLOWLIST)).toBe(true);
    expect(isUrlAllowed("https://www.anikoto.tv/ep-12", DEFAULT_ALLOWLIST)).toBe(true);
  });

  it("strictly blocks non-allowlisted sites like YouTube and browser pages", () => {
    expect(isUrlAllowed("https://www.youtube.com/watch?v=dQw4w9WgXcQ", DEFAULT_ALLOWLIST)).toBe(false);
    expect(isUrlAllowed("https://www.crunchyroll.com/watch/123", DEFAULT_ALLOWLIST)).toBe(false);
    expect(isUrlAllowed("chrome://extensions", DEFAULT_ALLOWLIST)).toBe(false);
    expect(isUrlAllowed("http://anikoto.to/watch/1", DEFAULT_ALLOWLIST)).toBe(false);
  });

  it("supports shorthand domain patterns, subdomains, and localhost ports", () => {
    const patterns = ["anikoto.to", "https://*.example.com/*", "http://localhost:8765/*"];
    expect(isUrlAllowed("https://anikoto.to/watch/x", patterns)).toBe(true);
    expect(isUrlAllowed("https://sub.example.com/player", patterns)).toBe(true);
    expect(isUrlAllowed("https://example.com/player", patterns)).toBe(true);
    expect(isUrlAllowed("http://localhost:8765/fixture", patterns)).toBe(true);
    expect(isUrlAllowed("http://localhost:9000/fixture", patterns)).toBe(false);
  });

  it("rejects empty or overly broad wildcard catch-all patterns", () => {
    expect(compileAllowlistPattern("")).toBeNull();
    expect(compileAllowlistPattern("*")).toBeNull();
    expect(compileAllowlistPattern("https://*/*")).toBeNull();
  });
});
