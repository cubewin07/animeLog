import type { ExtensionSettings } from "./types";

export const DEFAULT_ALLOWLIST = ["https://anikoto.*/*"];

export const DEFAULT_SETTINGS: ExtensionSettings = {
  apiBaseUrl: "http://127.0.0.1:8000",
  token: "",
  allowlist: [...DEFAULT_ALLOWLIST],
  sessionTracking: "prompt",
  displayMode: "auto",
  pauseOnPanel: false,
  lookbackSec: 120,
  clipMaxMb: 85,
  videoBitrate: 2_000_000,
};

export function normalizeApiBaseUrl(raw: string): string {
  return (raw || DEFAULT_SETTINGS.apiBaseUrl).trim().replace(/\/+$/, "");
}

function within(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

/** The same limits as the fields in Settings, which a typed number can get past. */
export function clampClipSettings<T extends Pick<ExtensionSettings, "lookbackSec" | "clipMaxMb">>(settings: T): T {
  return {
    ...settings,
    lookbackSec: within(settings.lookbackSec, 15, 300, DEFAULT_SETTINGS.lookbackSec),
    clipMaxMb: within(settings.clipMaxMb, 10, 95, DEFAULT_SETTINGS.clipMaxMb),
  };
}

export async function getSettings(): Promise<ExtensionSettings> {
  const { settings } = await chrome.storage.local.get("settings");
  const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  merged.apiBaseUrl = normalizeApiBaseUrl(merged.apiBaseUrl);
  merged.allowlist = Array.isArray(merged.allowlist)
    ? merged.allowlist.map((p: unknown) => String(p || "").trim()).filter(Boolean)
    : [...DEFAULT_ALLOWLIST];
  return clampClipSettings(merged);
}

export async function saveSettings(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next = clampClipSettings<ExtensionSettings>({
    ...current,
    ...patch,
    apiBaseUrl: normalizeApiBaseUrl(patch.apiBaseUrl ?? current.apiBaseUrl),
  });
  await chrome.storage.local.set({ settings: next });
  return next;
}
