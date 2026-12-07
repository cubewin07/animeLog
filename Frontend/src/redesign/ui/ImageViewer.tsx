import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from './Dialog';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';
import { isTyping } from './keys';
import './imageViewer.css';
import { SLOT, bg, sized } from './images';

export interface ViewerImage {
  id: number;
  url: string | null;
  thumbUrl: string | null;
  alt: string;
  /** What the image belongs to: "Scene · Frieren ep 1", "Kurisu Makise", "Steins;Gate". */
  owner?: { label: string; href?: string };
}

interface ImageViewerProps {
  images: ViewerImage[];
  startIndex?: number;
  onClose: () => void;
  title?: string;
  /** Side-panel actions for the current image (Use as cover, Edit…). */
  actions?: (image: ViewerImage) => ReactNode;
}

/** Large image on a dark stage, ‹ › and ← →, a thumbnail strip, and where it came from (DESIGN §6). */
export function ImageViewer({ images, startIndex = 0, onClose, title = 'Image', actions }: ImageViewerProps) {
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(images.length - 1, 0)));
  const count = images.length;
  const image = images[index];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      if (event.key === 'ArrowLeft') setIndex((i) => (i - 1 + count) % count);
      if (event.key === 'ArrowRight') setIndex((i) => (i + 1) % count);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count]);

  if (!image) return null;

  return (
    <Dialog title={title} onClose={onClose} size="wide" className="viewer">
      <div className="viewer-layout">
        <div>
          <div className="viewer-stage">
            {image.url ? (
              <img src={image.url} alt={image.alt} />
            ) : (
              <p className="viewer-missing">This image has no file.</p>
            )}
            {count > 1 && (
              <>
                <button
                  type="button"
                  className="viewer-nav is-prev"
                  aria-label="Previous image"
                  onClick={() => setIndex((index - 1 + count) % count)}
                >
                  <ChevronLeftIcon />
                </button>
                <button
                  type="button"
                  className="viewer-nav is-next"
                  aria-label="Next image"
                  onClick={() => setIndex((index + 1) % count)}
                >
                  <ChevronRightIcon />
                </button>
              </>
            )}
          </div>
          {count > 1 && (
            <div className="viewer-strip" role="group" aria-label="All images">
              {images.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  className="viewer-thumb im"
                  style={bg(sized(item.thumbUrl, SLOT.small))}
                  aria-label={`Image ${i + 1}: ${item.alt}`}
                  aria-current={i === index ? 'true' : undefined}
                  onClick={() => setIndex(i)}
                />
              ))}
            </div>
          )}
        </div>
        <aside className="viewer-side">
          <p className="dim num">
            {index + 1} of {count}
          </p>
          {image.owner && (
            <p>
              <span className="dim">From </span>
              {image.owner.href ? (
                <Link to={image.owner.href} onClick={onClose}>
                  {image.owner.label}
                </Link>
              ) : (
                image.owner.label
              )}
            </p>
          )}
          {actions && <div className="viewer-actions">{actions(image)}</div>}
        </aside>
      </div>
    </Dialog>
  );
}
