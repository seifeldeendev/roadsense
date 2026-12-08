import { useEffect, useState } from 'react';
import type { Destination, LatLng } from '@/models/entities';
import { useDependencies } from '@/models/di/DependenciesProvider';

export const PLACE_SEARCH_DEBOUNCE_MS = 400;
export const MIN_PLACE_QUERY_LENGTH = 3;

export type PlaceSearch = {
  // Live places for the query (any real place in Egypt, Arabic or English).
  results: Destination[];
  searching: boolean;
  // A message for the driver when the search could not run (offline…).
  error: string | null;
};

type Answer = { query: string; results: Destination[]; error: string | null };

// Live place search for a search box, debounced so typing doesn't flood the
// service, nearest `near` first.
export function usePlaceSearch(query: string, near: LatLng | null): PlaceSearch {
  const { geocoder, analytics } = useDependencies();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const q = query.trim();
  const wanted = q.length >= MIN_PLACE_QUERY_LENGTH ? q : null;
  // The bias only needs to be roughly right: ~1 km steps don't re-run the search.
  const nearLat = near === null ? null : Math.round(near.lat * 100) / 100;
  const nearLng = near === null ? null : Math.round(near.lng * 100) / 100;

  useEffect(() => {
    if (wanted === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const bias = nearLat === null || nearLng === null ? undefined : { lat: nearLat, lng: nearLng };
      geocoder
        .search(wanted, bias)
        .then((results) => {
          analytics.track('destination_search', { search_term: wanted.slice(0, 100), results: results.length });
          if (!cancelled) setAnswer({ query: wanted, results, error: null });
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const message = err instanceof Error && err.message.length > 0 ? err.message : "Couldn't search places — try again";
          setAnswer({ query: wanted, results: [], error: message });
        });
    }, PLACE_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [wanted, nearLat, nearLng, geocoder, analytics]);

  if (wanted === null) return { results: [], searching: false, error: null };
  const current = answer !== null && answer.query === wanted ? answer : null;
  return { results: current?.results ?? [], searching: current === null, error: current?.error ?? null };
}
