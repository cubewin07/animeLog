import type { ReactNode } from 'react';
import './metaLine.css';

/**
 * A quiet "A · B · C" line. When it wraps, a dot never starts or ends a line: each part carries
 * the dot before it in a gutter that is clipped at the line start (DESIGN §4). Short parts stay whole.
 */
export function MetaLine({ parts }: { parts: string | readonly ReactNode[] }) {
  const list = (typeof parts === 'string' ? parts.split(' · ') : parts).filter(Boolean);
  return (
    <span className="meta-line">
      {list.map((part, i) => (
        <span key={i} className="meta-part">
          {i > 0 && <span className="meta-dot"> · </span>}
          {part}
        </span>
      ))}
    </span>
  );
}
