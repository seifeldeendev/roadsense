import { create } from 'zustand';
import type { LatLng } from '../entities';

interface NavigationState {
  // The route chosen in a planner, drawn on the Drive map; empty when none.
  // It only changes identity when the route does.
  driveRoute: LatLng[];
  // Shows a planned route on the Drive map; null clears it.
  showPlannedRoute(points: LatLng[] | null): void;
  reset(): void;
}

const NO_ROUTE: LatLng[] = [];

export function createNavigationStore() {
  const initial = { driveRoute: NO_ROUTE };
  return create<NavigationState>()((set) => ({
    ...initial,
    showPlannedRoute: (points) => set({ driveRoute: points ?? NO_ROUTE }),
    reset: () => set(initial),
  }));
}
