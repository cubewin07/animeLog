import { GeneratedPortrait } from '../ui/GeneratedPortrait';
import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Recap } from '../api/types';
import { nextSlideHint, recapSlides, type Slide } from '../data/recap';
import { useApi } from '../data/useApi';
import { GeneratedCover } from '../ui/GeneratedCover';
import { CharacterIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, LineIcon, SceneIcon } from '../ui/icons';
import { bg, SLOT, sized } from '../ui/images';
import { isTyping } from '../ui/keys';
import { shareRecapSlide } from '../ui/shareCard';
import { ErrorState, Loading } from '../ui/states';
import { TintedHero } from '../ui/TintedHero';
import { useToast } from '../ui/Toast';
import './recap.css';

function parseYear(raw: string | undefined): number | null {
  if (!raw) return new Date().getFullYear();
  if (!/^\d{4}$/.test(raw)) return null;
  return Number(raw);
}

function SlideVisual({ slide, year }: { slide: Slide; year: number }) {
  switch (slide.kind) {
    case 'numbers': {
      const useHours = slide.minutes >= 60;
      return (
        <div className="recap-numbers">
          <div className="recap-stats-primary">
            <div className="recap-stat-cell">
              <strong className="num display">{slide.episodes}</strong>
              <span>{slide.episodes === 1 ? 'episode' : 'episodes'}</span>
            </div>
            <div className="recap-stat-cell">
              <strong className="num display">{useHours ? slide.hours : slide.minutes}</strong>
              <span>{useHours ? (slide.hours === 1 ? 'hour watched' : 'hours watched') : 'minutes watched'}</span>
            </div>
          </div>
          <div className="recap-moment-grid">
            <div className="recap-moment-cell is-scene">
              <span className="recap-moment-label">
                <SceneIcon /> Scenes
              </span>
              <strong className="num display">{slide.momentCounts.SCENE}</strong>
            </div>
            <div className="recap-moment-cell is-line">
              <span className="recap-moment-label">
                <LineIcon /> Lines
              </span>
              <strong className="num display">{slide.momentCounts.LINE}</strong>
            </div>
            <div className="recap-moment-cell is-character">
              <span className="recap-moment-label">
                <CharacterIcon /> Characters
              </span>
              <strong className="num display">{slide.momentCounts.CHARACTER}</strong>
            </div>
          </div>
        </div>
      );
    }

    case 'line': {
      const { moment } = slide;
      const frameUrl = sized(moment.image_url, SLOT.recap);
      const where = moment.episode_number ? `${moment.series.title} · Ep ${moment.episode_number}` : moment.series.title;
      return (
        <>
          <div className={`recap-frame ratio-frame im${frameUrl ? '' : ' no-image'}`} style={bg(frameUrl)}>
            <span className="recap-subtitle">{moment.text}</span>
          </div>
          {moment.why && <p className="recap-why">{moment.why}</p>}
          <div className="recap-attribution">
            {moment.character && <b>{moment.character.name}</b>}
            <span className="dim">{where}</span>
          </div>
        </>
      );
    }

    case 'scene': {
      const { moment } = slide;
      const frameUrl = sized(moment.image_url, SLOT.recap);
      const where = moment.episode_number ? `${moment.series.title} · Ep ${moment.episode_number}` : moment.series.title;
      return (
        <>
          <div className={`recap-frame is-scene ratio-frame im${frameUrl ? '' : ' no-image'}`} style={bg(frameUrl)}>
            {!frameUrl && <span className="recap-frame-empty dim">Scene</span>}
          </div>
          <p className="recap-quote display">{moment.text}</p>
          {moment.why && <p className="recap-why">{moment.why}</p>}
          <div className="recap-attribution">
            <span className="dim">{where}</span>
          </div>
        </>
      );
    }

    case 'character_moment': {
      const { moment } = slide;
      const imageUrl = sized(moment.image_url ?? moment.character?.image_url, SLOT.recap);
      const where = moment.episode_number ? `${moment.series.title} · Ep ${moment.episode_number}` : moment.series.title;
      return (
        <>
          <div className="recap-portrait-wrap">
            <div className={`recap-portrait is-character im${imageUrl ? '' : ' hold'}`} style={bg(imageUrl)}>
              {!imageUrl && <span>No image yet</span>}
            </div>
          </div>
          <p className="recap-quote display">{moment.text}</p>
          {moment.why && <p className="recap-why">{moment.why}</p>}
          <div className="recap-attribution">
            {moment.character && <b>{moment.character.name}</b>}
            <span className="dim">{where}</span>
          </div>
        </>
      );
    }

    case 'character': {
      const { character } = slide;
      const portraitUrl = sized(character.image_url, SLOT.recap);
      return (
        <>
          <div className="recap-portrait-wrap">
            {portraitUrl ? (
              <div className="recap-portrait im" style={bg(portraitUrl)} />
            ) : (
              <GeneratedPortrait
                name={character.name}
                showTitle={character.series.title}
                className="recap-portrait"
                decorative
              />
            )}
          </div>
          <div className="recap-attribution">
            <b className="recap-subject display">{character.name}</b>
            <span className="dim">
              {character.series.title} · {character.moment_count}{' '}
              {character.moment_count === 1 ? 'moment' : 'moments'} in {year}
            </span>
          </div>
          {character.why && <p className="recap-why">{character.why}</p>}
        </>
      );
    }

    case 'show': {
      const { show } = slide;
      const coverUrl = sized(show.cover_url, SLOT.recap);
      return (
        <>
          <div className="recap-cover-wrap">
            {coverUrl ? (
              <div className="recap-cover ratio-cover im" style={bg(coverUrl)} role="img" aria-label={`${show.title} cover`} />
            ) : (
              <GeneratedCover title={show.title} japaneseTitle={show.japanese_title} slot="finale" className="recap-cover" />
            )}
          </div>
          <div className="recap-attribution">
            <b className="recap-subject display">{show.title}</b>
            {show.japanese_title && (
              <span className="dim" lang="ja">
                {show.japanese_title}
              </span>
            )}
            <span className="dim">
              {show.finished_release.title}
              {show.score !== null ? ` · ${show.score}/10` : ''} · Finished {show.finished_release.finish_date}
            </span>
          </div>
        </>
      );
    }
  }
}

function RecapStory({ recap }: { recap: Recap }) {
  const navigate = useNavigate();
  const toast = useToast();
  const slides = useMemo(() => recapSlides(recap), [recap]);
  const [rawIndex, setRawIndex] = useState(0);
  const [sharing, setSharing] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const index = slides.length ? Math.min(rawIndex, slides.length - 1) : 0;
  const slide = slides[index] ?? null;

  const close = useCallback(() => {
    navigate('/me');
  }, [navigate]);

  const prev = useCallback(() => {
    setRawIndex((i) => Math.max(0, i - 1));
  }, []);

  const next = useCallback(() => {
    setRawIndex((i) => Math.min(slides.length - 1, i + 1));
  }, [slides.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      if (document.querySelector('dialog[open]')) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        prev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, prev, next]);

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0) next();
    else prev();
  };

  const tintSeries = slide?.series
    ? { title: slide.series.title, image_url: slide.series.cover_url }
    : null;

  if (!slide) {
    return (
      <TintedHero variant="full" as="div" className="recap-backdrop" series={null}>
        <main className="recap-column recap-empty">
          <div className="recap-head">
            <span>Your {recap.year} in anime</span>
            <button type="button" className="icon-btn recap-close" aria-label="Close recap" onClick={close}>
              <CloseIcon />
            </button>
          </div>
          <div className="recap-empty-body">
            <h1>Nothing logged in {recap.year} yet</h1>
            <p className="dim">Watch an episode or save a moment to start this year’s story.</p>
            <Link className="btn btn-primary" to="/me">
              Back to Me
            </Link>
          </div>
        </main>
      </TintedHero>
    );
  }

  const onShare = async () => {
    if (!slide || sharing) return;
    setSharing(true);
    try {
      const outcome = await shareRecapSlide(slide, recap.year);
      if (outcome === 'shared') toast('Card shared');
      else if (outcome === 'downloaded') toast('Saved card as PNG');
    } catch (error) {
      toast(describeError(error));
    } finally {
      setSharing(false);
    }
  };

  const isFirst = index === 0;
  const isLast = index === slides.length - 1;

  return (
    <TintedHero variant="full" as="div" className="recap-backdrop" series={tintSeries}>
      <main className="recap-column" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="recap-track" role="group" aria-label={`Slide ${index + 1} of ${slides.length}`}>
          {slides.map((item, i) => (
            <button
              key={item.kind}
              type="button"
              className={`recap-seg${i <= index ? ' is-lit' : ''}`}
              aria-label={`Slide ${i + 1}: ${item.eyebrow}`}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => setRawIndex(i)}
            />
          ))}
        </div>

        <div className="recap-head">
          <span>Your {recap.year} in anime</span>
          <button type="button" className="icon-btn recap-close" aria-label="Close recap" onClick={close}>
            <CloseIcon />
          </button>
        </div>

        <div className="recap-intro">
          <span className="recap-eyebrow">{slide.eyebrow}</span>
          <h1>{slide.title}</h1>
        </div>

        <div className="recap-stage">
          <SlideVisual slide={slide} year={recap.year} />
        </div>

        <footer className="recap-foot">
          <span className="dim recap-hint">{nextSlideHint(slides, index, recap.year)}</span>
          <div className="recap-controls">
            {!isFirst && (
              <button type="button" className="btn recap-nav-btn" aria-label="Previous slide" onClick={prev}>
                <ChevronLeftIcon />
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary recap-share"
              disabled={sharing}
              onClick={() => void onShare()}
            >
              {sharing ? 'Preparing card…' : 'Share this card'}
            </button>
            {isLast ? (
              <Link className="btn recap-done-link" to="/me">
                Back to Me
              </Link>
            ) : (
              <button type="button" className="btn recap-nav-btn" aria-label="Next slide" onClick={next}>
                <ChevronRightIcon />
              </button>
            )}
          </div>
        </footer>
      </main>
    </TintedHero>
  );
}

/** Full-viewport yearly story recap (/me/recap/:year, DESIGN §5.8). */
export function RecapPage() {
  const { year: rawYear } = useParams();
  const navigate = useNavigate();
  const year = parseYear(rawYear);
  const resource = useApi<Recap>(year !== null ? paths.recap(year) : null);

  if (year === null) {
    return (
      <TintedHero variant="full" as="div" className="recap-backdrop" series={null}>
        <main className="recap-column recap-empty">
          <div className="recap-head">
            <span>Recap</span>
            <button
              type="button"
              className="icon-btn recap-close"
              aria-label="Close recap"
              onClick={() => navigate('/me')}
            >
              <CloseIcon />
            </button>
          </div>
          <div className="recap-empty-body">
            <h1>Unknown year</h1>
            <p className="dim">Pick a four-digit year to open its recap.</p>
            <Link className="btn btn-primary" to="/me">
              Back to Me
            </Link>
          </div>
        </main>
      </TintedHero>
    );
  }

  if (resource.pending) {
    return (
      <TintedHero variant="full" as="div" className="recap-backdrop" series={null}>
        <main className="recap-column">
          <div className="recap-head">
            <span>Your {year} in anime</span>
            <button
              type="button"
              className="icon-btn recap-close"
              aria-label="Close recap"
              onClick={() => navigate('/me')}
            >
              <CloseIcon />
            </button>
          </div>
          <Loading label="Building your recap" lines={4} height={24} />
        </main>
      </TintedHero>
    );
  }

  if (resource.data === undefined) {
    return (
      <TintedHero variant="full" as="div" className="recap-backdrop" series={null}>
        <main className="recap-column recap-empty">
          <div className="recap-head">
            <span>Your {year} in anime</span>
            <button
              type="button"
              className="icon-btn recap-close"
              aria-label="Close recap"
              onClick={() => navigate('/me')}
            >
              <CloseIcon />
            </button>
          </div>
          <div className="recap-empty-body">
            <ErrorState error={resource.error} onRetry={() => void resource.reload()} />
            <Link className="btn" to="/me">
              Back to Me
            </Link>
          </div>
        </main>
      </TintedHero>
    );
  }

  return <RecapStory key={year} recap={resource.data} />;
}
