import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Camera, Hazard, LatLng, MapType, MapFrame } from '@/models/entities';
import { fitRouteRegion } from '@/models/logic/drive/fitRegion';
import { DRIVING_MAP_RADIUS_M } from '@/models/logic/cameras/cameraRadii';
import { isMinorRegionChange, nearestPoints, pointsInView, regionCenter, viewRadiusM } from '@/models/logic/drive/fixedPoints';
import { visibleOnMap } from '@/models/logic/drive/mapLayers';
import { nearestRouteIndex } from '@/models/logic/drive/nearestRouteIndex';
import { isHazardExpired } from '@/models/logic/hazards/isHazardExpired';
import { splitRoute } from '@/models/logic/routes/splitRoute';
import { useCamerasAround } from '@/viewmodels/shared/cameraHooks';
import { useDependencies, useStores } from '@/models/di/DependenciesProvider';
import { DEFAULT_MAP_CENTER } from '@/models/utils/constants';
import { useLatest } from '@/viewmodels/shared/useLatest';

// The road database covers all of Egypt; the map draws only nearby points.
const MAX_MAP_POINTS = 150;
const MAX_IDLE_RADIUS_M = 30_000;
const METRES_PER_DEGREE = 111_000;

export type DriveMapViewModel = {
  // The first cameras for the map are still being looked up.
  isLoading: boolean;
  // The route split at the driver's progress (all of it ahead when not driving);
  // both empty when no route applies (a GPS drive with nothing planned).
  drivenRoute: LatLng[];
  remainingRoute: LatLng[];
  routeFrame: MapFrame;
  // What the map frames while not driving: the route, or the driver's real position.
  idleFitCoords: LatLng[];
  currentLocation: LatLng | null;
  cameras: Camera[];
  activeHazards: Hazard[];
  position: LatLng | null;
  heading: number;
  isDriving: boolean;
  mapType: MapType;
  showTraffic: boolean;
  northUp: boolean;
  // Viewport updates after the user pans or zooms the idle map; driving ignores them.
  onRegionChange: (region: MapFrame) => void;
};

export function useDriveMapViewModel(): DriveMapViewModel {
  const { useDriveStore, useHazardStore, useNavigationStore, useSettingsStore } = useStores();
  const { location } = useDependencies();
  const isDriving = useDriveStore((s) => s.isDriving);
  const position = useDriveStore((s) => s.position);
  const heading = useDriveStore((s) => s.heading);
  const currentLocation = useDriveStore((s) => s.currentLocation);
  const setCurrentLocation = useDriveStore((s) => s.setCurrentLocation);
  const hazards = useHazardStore((s) => s.hazards);
  const mapType = useSettingsStore((s) => s.mapType);
  const showTraffic = useSettingsStore((s) => s.showTraffic);
  const northUp = useSettingsStore((s) => s.northUp);
  const hiddenOnMap = useSettingsStore((s) => s.hiddenOnMap);

  // Where the driver really is, so the idle map opens there (like any navigation app).
  useEffect(() => {
    if (currentLocation !== null) return;
    let cancelled = false;
    void (async () => {
      if (!(await location.requestPermission())) return;
      const fix = await location.currentPosition();
      if (!cancelled && fix !== null) setCurrentLocation(fix);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentLocation, setCurrentLocation, location]);

  // The route chosen in a planner (empty when none).
  const routePoints = useNavigationStore((s) => s.driveRoute);

  // Before the first fix the map opens on central Cairo.
  const idleFitCoords = useMemo(() => {
    if (routePoints.length > 0) return routePoints;
    return [currentLocation ?? DEFAULT_MAP_CENTER];
  }, [routePoints, currentLocation]);
  const routeFrame = useMemo(() => fitRouteRegion(idleFitCoords), [idleFitCoords]);

  // What the idle map is looking at since the last pan/zoom, if the user moved it.
  const [viewport, setViewport] = useState<MapFrame | null>(null);

  // Viewport only shapes the idle map; while driving the vehicle is the centre.
  const onRegionChange = useCallback(
    (region: MapFrame) => {
      if (isDriving) return;
      setViewport((prev) => (isMinorRegionChange(prev, region) ? prev : region));
    },
    [isDriving],
  );

  // Driving: around the vehicle. Idle: whatever the map is framing (panned viewport,
  // or the route/position the map was fitted to).
  const shownArea = useMemo(() => {
    if (isDriving && position !== null) return { center: position, radiusM: DRIVING_MAP_RADIUS_M, viewport: null };
    if (!isDriving && viewport !== null) return { center: regionCenter(viewport), radiusM: viewRadiusM(viewport), viewport };
    const radiusM = Math.min(
      MAX_IDLE_RADIUS_M,
      Math.max(DRIVING_MAP_RADIUS_M, (Math.max(routeFrame.latitudeDelta, routeFrame.longitudeDelta) * METRES_PER_DEGREE) / 2),
    );
    return { center: regionCenter(routeFrame), radiusM, viewport: null };
  }, [isDriving, position, routeFrame, viewport]);
  // The working set around the driver, or a query of a panned or route-framed view.
  const around = useCamerasAround(shownArea.center, shownArea.radiusM);
  const cameras = around.cameras;
  const freshCameras = useMemo(() => {
    if (cameras === null) return null;
    const shown = visibleOnMap(cameras, hiddenOnMap);
    return shownArea.viewport !== null
      ? pointsInView(shown, shownArea.viewport, MAX_MAP_POINTS)
      : nearestPoints(shown, shownArea.center, MAX_MAP_POINTS, shownArea.radiusM);
  }, [cameras, hiddenOnMap, shownArea]);
  // The markers already drawn stay until the new area's cameras arrive.
  const visibleCameras = useLatest(freshCameras);

  // DEV-ONLY timing log, not committed: Drive tab mount to its first cameras on screen.
  const [mountedAt] = useState(() => performance.now());
  const timingLogged = useRef(false);
  useEffect(() => {
    if (!__DEV__ || timingLogged.current || visibleCameras === null) return;
    timingLogged.current = true;
    console.log(
      `[timing] Drive tab time-to-first-cameras: ${Math.round(performance.now() - mountedAt)} ms, ${visibleCameras.length} drawn`,
    );
  }, [visibleCameras, mountedAt]);

  // Re-evaluated whenever the hazard list changes (e.g. a vote expires one).
  const activeHazards = useMemo(
    () => visibleOnMap(hazards, hiddenOnMap).filter((hazard) => !isHazardExpired(hazard, new Date())),
    [hazards, hiddenOnMap],
  );
  const travelledIndex = useMemo(
    () => (position === null || routePoints.length === 0 ? -1 : nearestRouteIndex(routePoints, position)),
    [routePoints, position],
  );
  const { travelled: drivenRoute, ahead: remainingRoute } = useMemo(
    () => splitRoute(routePoints, isDriving ? travelledIndex : undefined),
    [routePoints, isDriving, travelledIndex],
  );

  return {
    isLoading: visibleCameras === null && !around.failed,
    drivenRoute,
    remainingRoute,
    routeFrame,
    idleFitCoords,
    currentLocation,
    cameras: visibleCameras ?? [],
    activeHazards,
    position,
    heading,
    isDriving,
    mapType,
    showTraffic,
    northUp,
    onRegionChange,
  };
}
