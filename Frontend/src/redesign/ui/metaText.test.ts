import { describe, expect, it } from "vitest";
import { tidyMeta } from "./metaText";

const NB = " ";

describe("tidyMeta", () => {
  it("keeps short parts whole and the dot at the end of a line", () => {
    expect(tidyMeta("Steins;Gate · Season 1 · 10/10 · 24 August 2026")).toBe(
      `Steins;Gate${NB}· Season${NB}1${NB}· 10/10${NB}· 24${NB}August${NB}2026`,
    );
  });

  it("lets a long part (a long show title) still wrap inside", () => {
    expect(tidyMeta("Frieren: Beyond Journey's End · Ep 9 of 28")).toBe(
      `Frieren: Beyond Journey's End${NB}· Ep${NB}9${NB}of${NB}28`,
    );
  });

  it("leaves a line without dots alone", () => {
    expect(tidyMeta("Movie")).toBe("Movie");
  });
});
