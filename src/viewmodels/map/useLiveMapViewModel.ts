import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import type { Camera, Hazard, HazardKind, LatLng, MapFrame, MapType } from '@/models/entities';
import { fitRouteRegion } from '@/models/logic/drive/fitRegion';
import { LIVE_MAP_RADIUS_M } from '@/models/logic/cameras/cameraRadii';
import {
  alertTargetFor,
  isMinorRegionChange,
  nearestPoints,
  pointsInView,
  regionCenter,
  viewRadiusM,
} from '@/models/logic/drive/fixedPoints';
import { visibleOnMap } from '@/models/logic/drive/mapLayers';
import { isHazardExpired } from '@/models/logic/hazards/isHazardExpired';
import { useLatest } from '@/viewmodels/shared/useLatest';
import { useCamerasAround } from '@/viewmodels/shared/cameraHooks';
import { useStores } from '@/models/di/DependenciesProvider';

export type MapFilterKey = 'all' | HazardKind;

// The road database covers all of Egypt; only the nearest points around the
// driver are drawn so the map stays responsive.
const MAX_FIXED_POINTS = 150;

// The view picks each chip's icon from its key; 'all' has none.
export type MapFilterChipVm = {
  key: MapFilterKey;
  label: string;
  selected: boolean;
};

const CHIPS: readonly { key: MapFilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'camera', label: 'Cameras' },
  { key: 'police', label: 'Police' },
  { key: 'bump', label: 'Bumps' },
  { key: 'accident', label: 'Accidents' },
  { key: 'pothole', label: 'Potholes' },
  { key: 'checkpoint', label: 'Checkpoints' },
  { key: 'flooding', label: 'Flooding' },
];

const ALL: ReadonlySet<MapFilterKey> = new Set(['all']);

export type LiveMapViewModel = {
  isLoading: boolean;
  error: string | null;
  retry: () => void;
  chips: MapFilterChipVm[];
  toggleFilter: (key: MapFilterKey) => void;
  resetFilters: () => void;
  visibleCameras: Camera[];
  visibleHazards: Hazard[];
  fitCoords: LatLng[];
  frame: MapFrame;
  hasMarkers: boolean;
  summaryLine: string;
  openReport: (id: string) => void;
  planRoute: () => void;
  mapType: MapType;
  showTraffic: boolean;
  // Viewport updates after the user pans or zooms; recentre discards it and
  // goes back to the alerts around the driver.
  onRegionChange: (region: MapFrame) => void;
  recentre: () => void;
};

function toKindKeys(kinds: ReadonlySet<MapFilterKey>): HazardKind[] {
  return Array.from(kinds).filter((key): key is HazardKind => key !== 'all');
}

export function useLiveMapViewModel(): LiveMapViewModel {
  const { useDriveStore, useHazardStore, useNavigationStore, useSettingsStore } = useStores();
  const hazards = useHazardStore((s) => s.hazards);
  const hazardsLoading = useHazardStore((s) => s.isLoading);
  const error = useHazardStore((s) => s.error);
  const load = useHazardStore((s) => s.load);
  const loadUnless = useHazardStore((s) => s.loadUnless);
  const mapType = useSettingsStore((s) => s.mapType);
  const showTraffic = useSettingsStore((s) => s.showTraffic);
  const currentLocation = useDriveStore((s) => s.currentLocation);
  const demoRoute = useNavigationStore((s) => s.demoRoute);
  const hiddenOnMap = useSettingsStore((s) => s.hiddenOnMap);
  const [selected, setSelected] = useState<ReadonlySet<MapFilterKey>>(ALL);
  // What the map has been showing since the user last moved it, or null before
  // the first pan (when the points still track the driver).
  const [viewport, setViewport] = useState<MapFrame | null>(null);

  const onRegionChange = useCallback(
    (region: MapFrame) => {
      // Skips the nudges of a routine pan/zoom that change nothing visibly.
      setViewport((prev) => (isMinorRegionChange(prev, region) ? prev : region));
    },
    [],
  );

  const recentre = useCallback(() => {
    // The driver is put back into view, so viewport tracking starts over.
    setViewport(null);
  }, []);

  useEffect(() => {
    void loadUnless((state) => state.hasLoaded || state.hazards.length > 0 || state.isLoading);
  }, [loadUnless]);

  const toggleFilter = useCallback((key: MapFilterKey) => {
    setSelected((prev) => {
      if (key === 'all') {
        return prev.has('all') ? prev : ALL;
      }
      const next = new Set(prev);
      next.delete('all');
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next.size === 0 ? ALL : next;
    });
  }, []);

  const resetFilters = useCallback(() => setSelected(ALL), []);

  const activeHazards = useMemo(
    () => visibleOnMap(hazards, hiddenOnMap).filter((hazard) => !isHazardExpired(hazard, new Date())),
    [hazards, hiddenOnMap],
  );

  // Memoised so marker lists (and the map re-fit they drive) only change with the filters.
  const kindKeys = useMemo(
    () => (selected.has('all') ? null : toKindKeys(selected)),
    [selected],
  );

  // Around the driver from the working set; after a pan, a query of the view.
  const around = useCamerasAround(
    viewport !== null ? regionCenter(viewport) : (currentLocation ?? demoRoute[0]),
    viewport !== null ? viewRadiusM(viewport) : LIVE_MAP_RADIUS_M,
  );
  const cameras = around.cameras;
  const freshCameras = useMemo(() => {
    if (cameras === null) return null;
    const shownCameras = visibleOnMap(cameras, hiddenOnMap);
    // After a pan, the drawn points follow what the map is looking at.
    if (viewport !== null) return pointsInView(shownCameras, viewport, MAX_FIXED_POINTS);
    return nearestPoints(shownCameras, currentLocation ?? demoRoute[0], MAX_FIXED_POINTS, LIVE_MAP_RADIUS_M);
  }, [cameras, hiddenOnMap, viewport, currentLocation, demoRoute]);
  // The markers already drawn stay until the new view's cameras arrive.
  const latestCameras = useLatest(freshCameras);
  const nearbyCameras = useMemo(() => latestCameras ?? [], [latestCameras]);
  // Waits for the first cameras as it did when every camera loaded with the hazards.
  const isLoading = hazardsLoading || (latestCameras === null && !around.failed);

  const visibleCameras = useMemo(
    () =>
      kindKeys === null
        ? nearbyCameras
        : nearbyCameras.filter((camera) => kindKeys.includes(alertTargetFor(camera.type))),
    [nearbyCameras, kindKeys],
  );

  const visibleHazards = useMemo(
    () =>
      kindKeys === null
        ? activeHazards
        : activeHazards.filter((hazard) => kindKeys.includes(hazard.type)),
    [activeHazards, kindKeys],
  );

  const fitCoords = useMemo<LatLng[]>(
    () => [
      ...visibleCameras.map((camera) => ({ lat: camera.lat, lng: camera.lng })),
      ...visibleHazards.map((hazard) => ({ lat: hazard.lat, lng: hazard.lng })),
    ],
    [visibleCameras, visibleHazards],
  );

  const chips: MapFilterChipVm[] = useMemo(
    () => CHIPS.map((chip) => ({ ...chip, selected: selected.has(chip.key) })),
    [selected],
  );

  const cameraCount = visibleCameras.length;
  const hazardCount = visibleHazards.length;
  const summaryLine =
    // Cameras, police posts and speed bumps together.
    `${cameraCount} road alert${cameraCount === 1 ? '' : 's'} · ` +
    `${hazardCount} hazard${hazardCount === 1 ? '' : 's'} nearby`;

  const openReport = useCallback((id: string) => {
    router.push(`/report/${id}`);
  }, []);

  const planRoute = useCallback(() => {
    router.push('/route-preview');
  }, []);

  const frame = useMemo(() => fitRouteRegion(fitCoords), [fitCoords]);

  return {
    isLoading,
    error,
    retry: load,
    chips,
    toggleFilter,
    resetFilters,
    visibleCameras,
    visibleHazards,
    fitCoords,
    frame,
    hasMarkers: cameraCount + hazardCount > 0,
    summaryLine,
    openReport,
    planRoute,
    mapType,
    showTraffic,
    onRegionChange,
    recentre,
  };
}
