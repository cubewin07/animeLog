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

export async function getSettings(): Promise<ExtensionSettings> {
  const { settings } = await chrome.storage.local.get("settings");
  const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  merged.apiBaseUrl = normalizeApiBaseUrl(merged.apiBaseUrl);
  merged.allowlist = Array.isArray(merged.allowlist)
    ? merged.allowlist.map((p: unknown) => String(p || "").trim()).filter(Boolean)
    : [...DEFAULT_ALLOWLIST];
  return merged;
}

export async function saveSettings(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = {
    ...current,
    ...patch,
    apiBaseUrl: normalizeApiBaseUrl(patch.apiBaseUrl ?? current.apiBaseUrl),
    allowlist: (patch.allowlist ?? current.allowlist).map((p) => p.trim()).filter(Boolean),
  };
  await chrome.storage.local.set({ settings: next });
  return next;
}
