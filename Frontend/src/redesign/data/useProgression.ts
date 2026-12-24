import { useMemo } from 'react';
import { paths } from '../api/endpoints';
import type { JournalStats, Series } from '../api/types';
import { computeProgression } from './progression';
import type { ActivityEvent, AnimeSeries, FavoriteCharacter, Rewatch } from './progression/journal';
import type { ProgressionResult } from './progression/types';
import { useApi } from './useApi';

/** Computes the user's progression (level, XP, streak, achievements) from shared cached API reads. */
export function useProgression(): {
  progress: ProgressionResult | null;
  pending: boolean;
  error: unknown;
  reload: () => Promise<void>;
} {
  const series = useApi<Series[]>(paths.series());
  const characters = useApi<FavoriteCharacter[]>(paths.characters());
  const rewatches = useApi<Rewatch[]>(paths.rewatches());
  const activity = useApi<ActivityEvent[]>(paths.activity());
  const stats = useApi<JournalStats>(paths.stats());

  const progress = useMemo(() => {
    if (!series.data || !characters.data || !rewatches.data || !activity.data) return null;
    return computeProgression({
      seriesList: series.data as unknown as AnimeSeries[],
      characterList: characters.data,
      rewatchList: rewatches.data,
      activityList: activity.data,
      momentCounts: stats.data?.momentCounts,
    });
  }, [series.data, characters.data, rewatches.data, activity.data, stats.data]);

  const pending = series.pending || characters.pending || rewatches.pending || activity.pending;
  const error = series.error ?? characters.error ?? rewatches.error ?? activity.error;
  const reload = async () => {
    await Promise.all([series.reload(), characters.reload(), rewatches.reload(), activity.reload(), stats.reload()]);
  };

  return { progress, pending, error, reload };
}
