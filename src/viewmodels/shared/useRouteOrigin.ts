import { useCallback } from 'react';
import type { LatLng } from '@/models/entities';
import { useDependencies, useStores } from '@/models/di/DependenciesProvider';
import { DEFAULT_MAP_CENTER } from '@/models/utils/constants';

// Shown when a route is asked for before the phone has a position.
export const NO_LOCATION_FOR_ROUTE = 'Turn on location to plan a route from where you are';

export type RouteOrigin = {
  // The phone's last fix, or null before the first one.
  fix: LatLng | null;
  // Where distances to places are measured from: the fix, else central Cairo.
  reference: LatLng;
  label: string;
  // The fix, asking the phone for one when none has arrived; null when location is off.
  requireFix: () => Promise<LatLng | null>;
};

// Routes start where the driver really is.
export function useRouteOrigin(): RouteOrigin {
  const { useDriveStore } = useStores();
  const { location } = useDependencies();
  const fix = useDriveStore((s) => s.currentLocation);
  const setCurrentLocation = useDriveStore((s) => s.setCurrentLocation);

  const requireFix = useCallback(async () => {
    if (fix !== null) return fix;
    const fresh = (await location.requestPermission()) ? await location.currentPosition() : null;
    if (fresh !== null) setCurrentLocation(fresh);
    return fresh;
  }, [fix, location, setCurrentLocation]);

  return {
    fix,
    reference: fix ?? DEFAULT_MAP_CENTER,
    label: fix !== null ? 'Current location' : 'Waiting for your location',
    requireFix,
  };
}
