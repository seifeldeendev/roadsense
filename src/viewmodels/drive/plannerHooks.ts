import { useEffect, useState } from 'react';
import type { LatLng } from '@/models/entities';
import { useDependencies } from '@/models/di/DependenciesProvider';

const SEARCH_DEBOUNCE_MS = 400;
// "Street · Area" label for the dropped pin, refreshed after the map settles.
export function usePinLabel(center: LatLng | null): string {
  const { geocoder } = useDependencies();
  const [label, setLabel] = useState('Dropped pin');
  useEffect(() => {
    if (center === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void geocoder.describe(center).then((place) => {
        if (cancelled) return;
        setLabel(place === null ? 'Dropped pin' : [place.name, place.area].filter(Boolean).join(' · '));
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [center, geocoder]);
  return label;
}
