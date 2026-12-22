import { useEffect, useState } from "react";
import { WhichShow } from "../panel/WhichShow";
import type { PendingQueueItem } from "../shared/types";

export function PopupApp() {
  const [items, setItems] = useState<PendingQueueItem[]>([]);
  const [authError, setAuthError] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  async function refresh() {
    const [pendingRes, statusRes] = await Promise.all([
      chrome.runtime.sendMessage({ type: "list-pending" }) as Promise<{ items?: PendingQueueItem[] }>,
      chrome.runtime.sendMessage({ type: "get-status" }) as Promise<{ authError?: boolean }>,
    ]);
    setItems(pendingRes?.items ?? []);
    setAuthError(Boolean(statusRes?.authError));
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function retryNow() {
    setRetrying(true);
    try {
      await chrome.runtime.sendMessage({ type: "retry-queue" });
      await refresh();
    } finally {
      setRetrying(false);
    }
  }

  const linkingItem = items.find((i) => i.id === linkingId) ?? null;

  return (
    <main className="pop-shell">
      <header className="pop-head">
        <h1>AnimeLog Capture</h1>
        <button type="button" className="mini-btn" onClick={() => void chrome.runtime.openOptionsPage()}>
          Settings
        </button>
      </header>

      {authError && (
        <div className="banner">
          <div className="banner-title">Token rejected (401)</div>
          <span>Check your client token in Settings to resume syncing.</span>
        </div>
      )}

      {linkingItem && (
        <WhichShow
          key={linkingItem.id}
          detected={linkingItem.detected ?? null}
          pendingItemId={linkingItem.id}
          onLinked={() => {
            setLinkingId(null);
            void refresh();
          }}
          onCancel={() => setLinkingId(null)}
        />
      )}

      {items.length === 0 ? (
        <span className="pop-meta">Everything synced. Press ⌘⇧1 while watching to capture a moment.</span>
      ) : (
        <>
          <ul className="pop-list">
            {items.map((item) => (
              <li key={item.id} className="pop-item">
                <div>{String(item.payload.text || item.kind)}</div>
                <div className="pop-meta">
                  {item.needsShow ? "Needs show link" : `Queued · ${item.attempts} tries`}
                </div>
                {item.lastError && <div className="pop-err">{item.lastError}</div>}
                {item.needsShow && (
                  <button type="button" className="mini-btn accent" onClick={() => setLinkingId(item.id)}>
                    Which show is this?
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="mini-btn" disabled={retrying} onClick={() => void retryNow()}>
            {retrying ? "Retrying…" : "Retry now"}
          </button>
        </>
      )}
    </main>
  );
}
