import { resolve } from "node:path";
import { defineConfig } from "vite";

// Content scripts are injected via chrome.scripting.executeScript and must be classic IIFE scripts.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist/content",
    emptyOutDir: false,
    target: "es2022",
    lib: {
      entry: resolve(import.meta.dirname, "src/content/detector.ts"),
      name: "AnimeLogDetector",
      formats: ["iife"],
      fileName: () => "detector.js",
    },
    rollupOptions: {
      output: {
        extend: true,
      },
    },
  },
});
