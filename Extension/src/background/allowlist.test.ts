import { describe, expect, it } from "vitest";
import { compileAllowlistPattern, isUrlAllowed } from "./allowlist";

describe("allowlist matching", () => {
  it("matches rotating anikoto TLDs and subdomains", () => {
    const list = ["https://anikoto.*/*"];
    expect(isUrlAllowed("https://anikoto.to/watch/frieren-ep-5", list)).toBe(true);
    expect(isUrlAllowed("https://anikoto.bz/watch/solo-leveling", list)).toBe(true);
    expect(isUrlAllowed("https://www.anikoto.tv/watch/one-piece", list)).toBe(true);
  });

  it("blocks YouTube, random sites, and internal browser URLs", () => {
    const list = ["https://anikoto.*/*"];
    expect(isUrlAllowed("https://www.youtube.com/watch?v=dQw4w9WgXcQ", list)).toBe(false);
    expect(isUrlAllowed("https://netflix.com/watch/123", list)).toBe(false);
    expect(isUrlAllowed("chrome://extensions", list)).toBe(false);
    expect(isUrlAllowed("about:blank", list)).toBe(false);
    expect(isUrlAllowed("http://anikoto.to/watch/1", list)).toBe(false); // scheme mismatch
  });

  it("supports shorthand domains and explicit localhost ports", () => {
    expect(isUrlAllowed("https://anikoto.to/watch/1", ["anikoto.*"])).toBe(true);
    expect(isUrlAllowed("http://localhost:8765/player.html", ["http://localhost:8765/*"])).toBe(true);
    expect(isUrlAllowed("http://localhost:3000/player.html", ["http://localhost:8765/*"])).toBe(false);
  });

  it("rejects empty or overly broad wildcard patterns", () => {
    expect(compileAllowlistPattern("")).toBeNull();
    expect(compileAllowlistPattern("*")).toBeNull();
    expect(compileAllowlistPattern("https://*/*")).toBeNull();
  });
});
