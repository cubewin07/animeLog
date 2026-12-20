import { useEffect, useState } from "react";
import { compileAllowlistPattern, isUrlAllowed } from "../background/allowlist";
import { DEFAULT_ALLOWLIST, DEFAULT_SETTINGS, getSettings, saveSettings } from "../shared/settings";
import type { DisplayMode, ExtensionSettings, SessionTrackingMode } from "../shared/types";

export function OptionsApp() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [newPattern, setNewPattern] = useState("");
  const [patternError, setPatternError] = useState<string | null>(null);
  const [testUrl, setTestUrl] = useState("https://anikoto.to/watch/frieren-ep-5");
  const [connStatus, setConnStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [hasHostAccess, setHasHostAccess] = useState(false);
  const [displayCount, setDisplayCount] = useState(1);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    void getSettings().then(setSettings);
    void chrome.permissions
      .contains({ origins: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"] })
      .then(setHasHostAccess)
      .catch(() => setHasHostAccess(false));
    chrome.system?.display
      ?.getInfo()
      .then((displays) => setDisplayCount(displays.length))
      .catch(() => {});
  }, []);

  async function persist(patch: Partial<ExtensionSettings>) {
    const next = await saveSettings(patch);
    setSettings(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
    await chrome.runtime.sendMessage({ type: "settings-updated" }).catch(() => {});
  }

  async function testConnection() {
    setConnStatus(null);
    await persist({ apiBaseUrl: settings.apiBaseUrl, token: settings.token });
    try {
      const res = (await chrome.runtime.sendMessage({
        type: "test-connection",
        apiBaseUrl: settings.apiBaseUrl,
        token: settings.token,
      })) as { ok: boolean; status?: number; error?: string; currentSession?: { series_title?: string } | null };
      if (res?.ok) {
        const extra = res.currentSession?.series_title
          ? ` Currently watching ${res.currentSession.series_title}.`
          : " Connected.";
        setConnStatus({ ok: true, text: `OK.${extra}` });
      } else {
        setConnStatus({
          ok: false,
          text: res?.status === 401 ? "Unauthorized (401) — check your token." : res?.error || "Could not connect.",
        });
      }
    } catch (err) {
      setConnStatus({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  }

  async function addAllowlistPattern() {
    const trimmed = newPattern.trim();
    if (!trimmed) return;
    if (!compileAllowlistPattern(trimmed)) {
      setPatternError("Enter a domain or URL pattern (e.g. https://anikoto.*/* or anikoto.to).");
      return;
    }
    setPatternError(null);
    if (!settings.allowlist.includes(trimmed)) {
      await persist({ allowlist: [...settings.allowlist, trimmed] });
    }
    setNewPattern("");
  }

  async function removeAllowlistPattern(pattern: string) {
    await persist({ allowlist: settings.allowlist.filter((p) => p !== pattern) });
  }

  async function grantHostAccess() {
    const granted = await chrome.permissions.request({
      origins: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
    });
    setHasHostAccess(granted);
    if (granted) {
      await chrome.runtime.sendMessage({ type: "settings-updated" }).catch(() => {});
    }
  }

  const testAllowed = testUrl.trim() ? isUrlAllowed(testUrl, settings.allowlist) : null;

  return (
    <main className="opt-shell">
      <header className="opt-header">
        <h1>AnimeLog Watch Capture</h1>
        <p>Auto-tracks episodes strictly on your allowlisted sites, and captures moments with ⌘⇧1.</p>
      </header>

      <section className="opt-card">
        <h2>Connection</h2>
        <div className="opt-field">
          <label htmlFor="api-url">AnimeLog API URL</label>
          <input
            id="api-url"
            className="opt-input"
            type="url"
            value={settings.apiBaseUrl}
            onChange={(e) => setSettings({ ...settings, apiBaseUrl: e.target.value })}
            onBlur={() => void persist({ apiBaseUrl: settings.apiBaseUrl })}
            placeholder="http://127.0.0.1:8000"
          />
        </div>
        <div className="opt-field">
          <label htmlFor="api-token">Client token (required when hosted)</label>
          <input
            id="api-token"
            className="opt-input"
            type="password"
            value={settings.token}
            onChange={(e) => setSettings({ ...settings, token: e.target.value })}
            onBlur={() => void persist({ token: settings.token })}
            placeholder="al_…"
          />
        </div>
        <div className="opt-row">
          <button
            type="button"
            className="opt-btn primary"
            onClick={() => void persist({ apiBaseUrl: settings.apiBaseUrl, token: settings.token })}
          >
            Save connection
          </button>
          <button type="button" className="opt-btn" onClick={() => void testConnection()}>
            Test connection
          </button>
          {savedNotice && <span className="opt-status ok">Saved</span>}
          {connStatus && <span className={`opt-status ${connStatus.ok ? "ok" : "err"}`}>{connStatus.text}</span>}
        </div>
      </section>

      <section className="opt-card">
        <h2>Allowed streaming sites</h2>
        <p className="opt-hint">
          The detector only runs on tabs matching this list. YouTube and other sites are never injected or sent to
          AnimeLog.
        </p>

        <ul className="opt-list">
          {settings.allowlist.map((pattern) => (
            <li key={pattern}>
              <span>{pattern}</span>
              <button type="button" className="opt-remove" onClick={() => void removeAllowlistPattern(pattern)}>
                Remove
              </button>
            </li>
          ))}
        </ul>

        <div className="opt-row">
          <input
            className="opt-input"
            value={newPattern}
            onChange={(e) => setNewPattern(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void addAllowlistPattern()}
            placeholder="https://anikoto.*/*"
            aria-label="New site pattern"
          />
          <button type="button" className="opt-btn" onClick={() => void addAllowlistPattern()}>
            Add site
          </button>
          <button
            type="button"
            className="opt-btn"
            onClick={() => void persist({ allowlist: [...DEFAULT_ALLOWLIST] })}
          >
            Reset default
          </button>
        </div>
        {patternError && <span className="opt-status err">{patternError}</span>}

        <div className="opt-field">
          <label htmlFor="url-test">Check a URL against your allowlist</label>
          <input
            id="url-test"
            className="opt-input"
            value={testUrl}
            onChange={(e) => setTestUrl(e.target.value)}
          />
          {testAllowed !== null && (
            <span className={`opt-status ${testAllowed ? "ok" : ""}`}>
              {testAllowed ? "Allowed — auto-tracking will run here." : "Ignored — nothing runs on this site."}
            </span>
          )}
        </div>

        <div className="opt-row">
          <button type="button" className="opt-btn" onClick={() => void grantHostAccess()} disabled={hasHostAccess}>
            {hasHostAccess ? "Embed frame access granted" : "Grant embed frame access"}
          </button>
          <span className="opt-hint">
            Needed once so the detector can reach rotating player iframes inside your allowlisted tabs.
          </span>
        </div>
      </section>

      <section className="opt-card">
        <h2>Auto-tracking &amp; panel</h2>
        <div className="opt-field">
          <label htmlFor="session-mode">Watch session tracking (always-on on allowlisted sites)</label>
          <select
            id="session-mode"
            className="opt-select"
            value={settings.sessionTracking}
            onChange={(e) => void persist({ sessionTracking: e.target.value as SessionTrackingMode })}
          >
            <option value="prompt">Start / pause / resume automatically, prompt to finish</option>
            <option value="auto">Start / pause / resume and auto-finish when episode ends</option>
            <option value="off">Off</option>
          </select>
        </div>

        <div className="opt-field">
          <label htmlFor="display-mode">Capture panel placement</label>
          <select
            id="display-mode"
            className="opt-select"
            value={settings.displayMode}
            onChange={(e) => void persist({ displayMode: e.target.value as DisplayMode })}
          >
            <option value="auto">Auto (second monitor if attached, overlay otherwise)</option>
            <option value="overlay">Overlay on the video</option>
            <option value="window">Second-monitor popup window</option>
          </select>
        </div>

        {displayCount > 1 && (
          <p className="opt-callout">
            Multiple displays detected ({displayCount}). On macOS, keep{" "}
            <strong>System Settings → Desktop &amp; Dock → &ldquo;Displays have separate Spaces&rdquo;</strong> enabled
            so the popup stays visible on the other monitor during fullscreen playback.
          </p>
        )}

        <label className="opt-checkbox">
          <input
            type="checkbox"
            checked={settings.pauseOnPanel}
            onChange={(e) => void persist({ pauseOnPanel: e.target.checked })}
          />
          Pause video while capture panel is open
        </label>
      </section>

      <section className="opt-card">
        <h2>Clip recording</h2>
        <div className="opt-field">
          <label htmlFor="lookback-sec">Rolling lookback buffer (seconds)</label>
          <input
            id="lookback-sec"
            className="opt-input"
            type="number"
            min={15}
            max={300}
            value={settings.lookbackSec}
            onChange={(e) => setSettings({ ...settings, lookbackSec: Number(e.target.value) || 120 })}
            onBlur={() => void persist({ lookbackSec: settings.lookbackSec })}
          />
        </div>
        <div className="opt-field">
          <label htmlFor="clip-max-mb">Clip size ceiling (MB, stays under Cloudinary 100 MB limit)</label>
          <input
            id="clip-max-mb"
            className="opt-input"
            type="number"
            min={10}
            max={95}
            value={settings.clipMaxMb}
            onChange={(e) => setSettings({ ...settings, clipMaxMb: Number(e.target.value) || 85 })}
            onBlur={() => void persist({ clipMaxMb: settings.clipMaxMb })}
          />
        </div>
      </section>
    </main>
  );
}
