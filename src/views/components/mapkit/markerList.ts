import { useMemo } from 'react';
import { Platform } from 'react-native';

// How many camera/hazard markers a map mounts at once. Each one is a native view
// snapshotted into a bitmap; Google Maps on Android slows down and flickers well
// before Apple Maps does, so Android gets the lower cap.
export const MAX_NATIVE_MARKERS = Platform.OS === 'android' ? 60 : 150;

type Identified = { id: string };

const byId = (a: Identified, b: Identified) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The markers to mount: the first `cap` items (lists arrive nearest-first), in a
// stable id order. Lists sorted by distance reorder on every GPS tick; moving a
// marker among its siblings makes Android remove and re-add the native marker,
// which is the visible flicker. In id order a marker only mounts or unmounts
// when it enters or leaves the set.
export function useMarkerList<T extends Identified>(items: readonly T[], cap: number = MAX_NATIVE_MARKERS): T[] {
  return useMemo(() => items.slice(0, cap).sort(byId), [items, cap]);
}
