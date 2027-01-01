import { useEffect, useRef, useState } from 'react';

/**
 * A text box kept in the URL: it writes itself there after a short pause in typing, and follows the
 * URL when something else changes it (Back, a link, a "clear" button). What the box wrote itself
 * never comes back to replace what you've typed since, so a trailing space stays put.
 */
export function useUrlText(
  value: string,
  write: (text: string) => void,
  delay = 150
): [string, (text: string) => void] {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [sent, setSent] = useState(value);
  const latestWrite = useRef(write);

  if (seen !== value) {
    setSeen(value);
    if (value !== sent) {
      setSent(value);
      setText(value);
    }
  }

  useEffect(() => {
    latestWrite.current = write;
  }, [write]);

  useEffect(() => {
    const next = text.trim();
    if (next === value.trim()) return;
    const timer = window.setTimeout(() => {
      setSent(next);
      latestWrite.current(next);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [text, value, delay]);

  return [text, setText];
}
