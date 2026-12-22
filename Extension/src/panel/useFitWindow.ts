import { useEffect, type RefObject } from "react";

/** Keeps the second-monitor window exactly as tall as the panel, at every step. */
export function useFitWindow(panel: RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let timers: number[] = [];
    const fit = async () => {
      const content = panel.current?.getBoundingClientRect().height;
      if (!content) return;
      const height = Math.min(screen.availHeight, Math.ceil(content) + window.outerHeight - window.innerHeight);
      const win = await chrome.windows.getCurrent();
      if (win.id != null && win.height !== height) await chrome.windows.update(win.id, { height });
    };
    // A new window can report its size before macOS has settled it, so check again shortly after.
    const settle = () => {
      timers.forEach(clearTimeout);
      void fit();
      timers = [150, 500].map((ms) => window.setTimeout(() => void fit(), ms));
    };
    const observer = new ResizeObserver(settle);
    observer.observe(document.getElementById("root")!);
    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [enabled, panel]);
}
