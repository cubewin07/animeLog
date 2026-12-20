import type { ReactNode } from 'react';
import type { Moment } from '../api/types';
import { formatTimestamp, whereFrom, whoOf } from './format';
import { KindLabel } from './kinds';
import './momentCard.css';
import { SLOT, sized, useLazyBackground } from './images';

interface MomentCardProps {
  moment: Moment;
  /** Opens the image viewer when the moment has images, the editor when it doesn't (DESIGN §6). */
  onOpen: (moment: Moment) => void;
  /** False on the show's own pages (show, character, episode): the page already names the show. */
  showSeries?: boolean;
}

function Picture({ moment }: { moment: Moment }) {
  const first = moment.images[0];
  if (!first?.thumb_url) {
    if (moment.kind === 'LINE') return <span className="mc-noimage" aria-hidden="true" />;
    return (
      <span className="mc-hold hold" aria-hidden="true">
        + Add image
      </span>
    );
  }
  return <LazyPicture url={sized(first.thumb_url, SLOT.card)} />;
}

function LazyPicture({ url }: { url: string | null }) {
  const [ref, style] = useLazyBackground<HTMLSpanElement>(url);
  return <span ref={ref} className="mc-image im" style={style} aria-hidden="true" />;
}

/** Quiet provenance line shown on extension-captured moments (e.g. "from anikoto · 12:34"). */
// eslint-disable-next-line react-refresh/only-export-components
export function sourceLine(moment: Pick<Moment, 'source_meta'>, time: string): string | null {
  const raw = moment.source_meta?.provider;
  const provider = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  if (!provider) return null;
  return time ? `from ${provider} · ${time}` : `from ${provider}`;
}

/** The three moment cards: scene, line, character moment (DESIGN §6 Moment cards). */
export function MomentCard({ moment, onOpen, showSeries = true }: MomentCardProps) {
  const who = whoOf(moment.characters);
  const where = showSeries
    ? whereFrom(moment.series_title, moment.episode_number)
    : moment.episode_number
      ? `Ep ${moment.episode_number}`
      : '';
  const extra = moment.images.length - 1;
  const time = formatTimestamp(moment.timestamp_seconds);
  const origin = sourceLine(moment, time);
  const kindClass = { SCENE: 'is-scene', LINE: 'is-line', CHARACTER: 'is-character' }[moment.kind];
  const hasImage = Boolean(moment.images[0]?.thumb_url);

  const caption = (
    <span className="mc-caption">
      <KindLabel kind={moment.kind} who={moment.kind === 'LINE' ? who : undefined} />
      {moment.kind !== 'LINE' && <span className="mc-text">{moment.text}</span>}
      {moment.kind === 'LINE' && moment.clip_url && <span className="mc-text">{moment.text}</span>}
      {/* The nameplate already names the show. */}
      {moment.kind === 'CHARACTER' ? (
        moment.episode_number ? (
          <small>Ep {moment.episode_number}</small>
        ) : null
      ) : where ? (
        <small>{where}</small>
      ) : null}
      {origin && <small className="mc-origin">{origin}</small>}
    </span>
  );

  if (moment.clip_url) {
    return (
      <article className={`moment-card ${kindClass} has-clip`}>
        <div className="mc-frame ratio-frame">
          <video className="mc-clip" src={moment.clip_url} controls preload="metadata" playsInline />
        </div>
        <button type="button" className="mc-caption-btn" onClick={() => onOpen(moment)}>
          {caption}
        </button>
      </article>
    );
  }

  return (
    // Named by what it shows, so the spoken name matches the visible words (WCAG 2.5.3).
    <button type="button" className={`moment-card ${kindClass}`} onClick={() => onOpen(moment)}>
      <span
        className={`mc-frame ${moment.kind === 'CHARACTER' ? 'ratio-portrait' : 'ratio-frame'}${hasImage ? '' : ' no-image'}`}
      >
        <Picture moment={moment} />
        {moment.kind === 'SCENE' && time && (
          <span className="mc-chip is-time num">
            <span className="visually-hidden">At </span>
            {time}
          </span>
        )}
        {extra > 0 && (
          <span className="mc-chip is-more">
            +{extra}
            <span className="visually-hidden"> more {extra === 1 ? 'picture' : 'pictures'}</span>
          </span>
        )}
        {moment.kind === 'LINE' && <span className="mc-subtitle">{moment.text}</span>}
        {moment.kind === 'CHARACTER' && (
          <span className="mc-nameplate">
            <b>{who || 'Someone'}</b>
            {showSeries && <span>{moment.series_title}</span>}
          </span>
        )}
      </span>
      {caption}
    </button>
  );
}

/** Masonry of moment cards: CSS columns, 3 × 270px (DESIGN §4). */
export function MomentGrid({ children }: { children: ReactNode }) {
  return <div className="moment-grid">{children}</div>;
}
