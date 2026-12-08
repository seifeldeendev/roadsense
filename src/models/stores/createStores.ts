import type { Dependencies } from '../di/dependencies';
import { createCameraStore } from './useCameraStore';
import { createDriveStore } from './useDriveStore';
import { createHazardStore } from './useHazardStore';
import { createNavigationStore } from './useNavigationStore';
import { createRouteStore } from './useRouteStore';
import { createSessionStore } from './useSessionStore';
import { createSettingsStore } from './useSettingsStore';
import { syncSettingsWithAccount } from './settingsSync';
import { syncAccountData } from './accountSync';
import { createThemeStore } from './useThemeStore';
import { createTripStore } from './useTripStore';

// The app's stores, built from one set of dependencies.
export type AppStores = {
  useCameraStore: ReturnType<typeof createCameraStore>;
  useDriveStore: ReturnType<typeof createDriveStore>;
  useHazardStore: ReturnType<typeof createHazardStore>;
  useNavigationStore: ReturnType<typeof createNavigationStore>;
  useRouteStore: ReturnType<typeof createRouteStore>;
  useSessionStore: ReturnType<typeof createSessionStore>;
  useSettingsStore: ReturnType<typeof createSettingsStore>;
  useThemeStore: ReturnType<typeof createThemeStore>;
  useTripStore: ReturnType<typeof createTripStore>;
};

export function createStores(deps: Dependencies): AppStores {
  // Theme first, then settings: each starts reading its saved state when it is
  // created, and the theme must be back before the first paint (the splash waits
  // for the session, read after it). As module singletons the root layout
  // imported the theme before the composition root built the session.
  const useThemeStore = createThemeStore(deps);
  const useSettingsStore = createSettingsStore(deps);
  const useSessionStore = createSessionStore(deps);
  const useHazardStore = createHazardStore(deps);
  const useTripStore = createTripStore(deps);
  const useRouteStore = createRouteStore(deps);
  // Signed-in drivers' settings, hazards, trips and recents follow their
  // account (see settingsSync.ts and accountSync.ts).
  syncSettingsWithAccount(useSessionStore, useSettingsStore, deps.settings);
  syncAccountData(
    { session: useSessionStore, hazards: useHazardStore, trips: useTripStore, routes: useRouteStore },
    deps.recents,
  );
  return {
    useThemeStore,
    useSettingsStore,
    useCameraStore: createCameraStore(deps),
    useDriveStore: createDriveStore(),
    useHazardStore,
    useNavigationStore: createNavigationStore(),
    useRouteStore,
    useSessionStore,
    useTripStore,
  };
}
