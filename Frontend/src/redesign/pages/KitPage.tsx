import { useState } from 'react';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Gallery, Moment, RankKindSlug, RankTarget, Series } from '../api/types';
import { useRanking } from '../data/rankings';
import { invalidate } from '../data/store';
import { useApi } from '../data/useApi';
import { Dialog } from '../ui/Dialog';
import { Dropzone } from '../ui/Dropzone';
import { countImages } from '../ui/files';
import { ImageViewer, type ViewerImage } from '../ui/ImageViewer';
import { MomentCard, MomentGrid } from '../ui/MomentCard';
import { RankingList, UnrankedList } from '../ui/RankingList';
import { Async, ErrorState } from '../ui/states';
import { useToast } from '../ui/Toast';
import { PlacePage } from './PlacePage';
import './kit.css';

function ownerOf(item: Gallery['results'][number]): ViewerImage['owner'] {
  if (item.character) return { label: item.character.name, href: `/character/${item.character.id}` };
  if (item.moment && item.series) {
    const kind = { SCENE: 'Scene', LINE: 'Line', CHARACTER: 'Character moment' }[item.moment.kind];
    const ep = item.moment.episode_number ? ` ep ${item.moment.episode_number}` : '';
    return { label: `${kind} · ${item.series.title}${ep}`, href: `/show/${item.series.id}/moments` };
  }
  return item.series ? { label: item.series.title, href: `/show/${item.series.id}` } : undefined;
}

function AddImagesDialog({ files, onClose }: { files: File[]; onClose: () => void }) {
  const toast = useToast();
  const shows = useApi<Series[]>(paths.series());
  const [series, setSeries] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = shows.data?.find((show) => show.id === series);

  const save = async () => {
    if (!chosen) return;
    setSaving(true);
    setError(null);
    try {
      await api.gallery.upload(files, { series: chosen.id });
      await invalidate('/gallery/', '/search/');
      toast(`${countImages(files.length)} saved to ${chosen.title}`);
      onClose();
    } catch (err) {
      setError(describeError(err));
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={`Add ${countImages(files.length)}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!chosen || saving} onClick={() => void save()}>
            {chosen ? `Save to ${chosen.title}` : 'Pick a show'}
          </button>
        </>
      }
    >
      <p className="label">Which show are they from?</p>
      <Async resource={shows} empty="Add a show first." isEmpty={(list) => list.length === 0}>
        {(list) => (
          <div className="segments kit-shows">
            {list.map((show) => (
              <button key={show.id} type="button" aria-pressed={series === show.id} onClick={() => setSeries(show.id)}>
                {show.title}
              </button>
            ))}
          </div>
        )}
      </Async>
      {error && (
        <p role="alert" className="kit-error">
          {error}
        </p>
      )}
    </Dialog>
  );
}

function GallerySection() {
  const gallery = useApi<Gallery>(paths.gallery({ limit: 12 }));
  const [viewing, setViewing] = useState<number | null>(null);
  const [adding, setAdding] = useState<File[] | null>(null);

  return (
    <section>
      <h2>Gallery, dropzone, dialog, viewer and toast</h2>
      <Dropzone onFiles={setAdding} catchPaste>
        Drop or paste screenshots here, or click to choose. Next you pick the show.
      </Dropzone>
      <Async resource={gallery} empty="No images here yet." isEmpty={(data) => data.results.length === 0}>
        {(data) => {
          const images: ViewerImage[] = data.results.map((item) => ({
            id: item.id,
            url: item.url,
            thumbUrl: item.thumb_url,
            alt: item.alt_text || item.title || 'Image',
            owner: ownerOf(item),
          }));
          return (
            <>
              <p className="dim">
                {data.counts.all} in all · {data.counts.series} series art · {data.counts.scene} scenes · {data.counts.line} lines ·{' '}
                {data.counts.character} characters
              </p>
              <div className="kit-masonry">
                {data.results.map((item, i) => (
                  <button key={item.id} type="button" className="kit-tile" onClick={() => setViewing(i)}>
                    {item.thumb_url ? <img src={item.thumb_url} alt={item.alt_text || item.title || 'Image'} loading="lazy" /> : null}
                  </button>
                ))}
              </div>
              {viewing !== null && <ImageViewer images={images} startIndex={viewing} onClose={() => setViewing(null)} />}
            </>
          );
        }}
      </Async>
      {adding && <AddImagesDialog files={adding} onClose={() => setAdding(null)} />}
    </section>
  );
}

function MomentsSection() {
  const toast = useToast();
  const moments = useApi<Moment[]>(paths.moments());
  const [viewing, setViewing] = useState<Moment | null>(null);

  return (
    <section>
      <h2>Moment cards</h2>
      <Async
        resource={moments}
        empty="No moments yet. Scenes, lines and character moments you save will show here."
        isEmpty={(list) => list.length === 0}
      >
        {(list) => (
          <MomentGrid>
            {list.map((moment) => (
              <MomentCard
                key={moment.id}
                moment={moment}
                onOpen={(m) => (m.images.length ? setViewing(m) : toast('The moment editor comes in Stage 5'))}
              />
            ))}
          </MomentGrid>
        )}
      </Async>
      {viewing && (
        <ImageViewer
          title={viewing.text}
          images={viewing.images.map((image) => ({
            id: image.id,
            url: image.url,
            thumbUrl: image.thumb_url,
            alt: image.alt_text || viewing.text,
            owner: { label: viewing.series_title, href: `/show/${viewing.series}` },
          }))}
          onClose={() => setViewing(null)}
        />
      )}
    </section>
  );
}

const RANKINGS: { slug: RankKindSlug; label: string }[] = [
  { slug: 'anime', label: 'Anime' },
  { slug: 'character', label: 'Characters' },
  { slug: 'scene', label: 'Scenes' },
  { slug: 'line', label: 'Lines' },
  { slug: 'character-moment', label: 'Character moments' },
];

function RankingSection() {
  const [kind, setKind] = useState<RankKindSlug>('anime');
  const [placing, setPlacing] = useState<RankTarget | null>(null);
  const ranking = useRanking(kind);

  return (
    <section>
      <h2>Ranking rows</h2>
      <div className="segments" role="group" aria-label="Ranking">
        {RANKINGS.map((item) => (
          <button
            key={item.slug}
            type="button"
            aria-pressed={kind === item.slug}
            onClick={() => {
              setKind(item.slug);
              setPlacing(null);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      {ranking.error !== undefined && <ErrorState error={ranking.error} />}
      <Async resource={ranking.view}>
        {(view) => (
          <>
            {view.entries.length === 0 && !placing && <p className="empty">Nothing ranked here yet.</p>}
            <RankingList
              entries={view.entries}
              variant={kind === 'character' ? 'characters' : 'default'}
              placing={placing}
              busy={ranking.busy}
              onPlaceAt={(index) => {
                if (placing) void ranking.place(placing, { index });
                setPlacing(null);
              }}
              onMove={(target, step) => void ranking.move(target, step)}
              onDrop={(target, place) => void ranking.place(target, place)}
            />
            {view.unranked.length > 0 && <h2>Not ranked yet</h2>}
            <UnrankedList
              items={view.unranked}
              placing={placing}
              busy={ranking.busy}
              onPlace={(target) => {
                if (target && view.entries.length === 0) {
                  void ranking.place(target, {});
                  return;
                }
                setPlacing(target);
              }}
            />
          </>
        )}
      </Async>
    </section>
  );
}

/** Every Stage 4 building block on your real data. Not a place in the app; linked from the footer. */
export function KitPage() {
  return (
    <PlacePage title="Components" lede="The building blocks of the new app, on your real data. The real screens come in Stage 5.">
      <MomentsSection />
      <RankingSection />
      <GallerySection />
    </PlacePage>
  );
}
