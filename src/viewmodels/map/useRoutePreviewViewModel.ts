import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import type { Destination, PlannedRoute, MapFrame, RouteAlert } from '@/models/entities';
import { describeRouteAlerts, getAlertsAlongRoute, routeAlertBounds } from '@/models/logic/routes/getAlertsAlongRoute';
import { bearingDeg } from '@/models/logic/drive/geo';
import { isHazardExpired } from '@/models/logic/hazards/isHazardExpired';
import { fitRouteRegion } from '@/models/logic/drive/fitRegion';
import { formatDistance, formatDuration } from '@/viewmodels/shared/format';
import { useAsyncResult } from '@/viewmodels/shared/useAsyncResult';
import { NO_LOCATION_FOR_ROUTE, useRouteOrigin } from '@/viewmodels/shared/useRouteOrigin';
import { openInGoogleMaps } from '@/viewmodels/shared/openInGoogleMaps';
import { usePlaceSearch } from '@/viewmodels/shared/usePlaceSearch';
import { useStores } from '@/models/di/DependenciesProvider';

const SUGGESTION_LIMIT = 5;
const START_MARKER_MIN_POINTS = 2;

export type RoutePreviewViewModel = {
  isLoading: boolean;
  error: string | null;
  retry: () => void;
  query: string;
  toValue: string;
  suggestions: Destination[];
  // Under the suggestions while live search runs or when it failed (offline…).
  searchNotice: string | null;
  selectedDestination: Destination | null;
  route: PlannedRoute | null;
  routeFrame: MapFrame | null;
  startHeading: number;
  startMarkerMinPoints: typeof START_MARKER_MIN_POINTS;
  summaryLine: string | null;
  countsLine: string | null;
  alerts: RouteAlert[];
  alertsEmpty: boolean;
  onQueryChange: (text: string) => void;
  chooseDestination: (id: string) => void;
  startDrive: () => void;
  openInGoogleMaps: () => void;
};

export function useRoutePreviewViewModel(): RoutePreviewViewModel {
  const { useCameraStore, useHazardStore, useNavigationStore, useRouteStore } = useStores();
  const findInBounds = useCameraStore((s) => s.findInBounds);
  const destinations = useRouteStore((s) => s.destinations);
  const selected = useRouteStore((s) => s.selected);
  const fetchedRoute = useRouteStore((s) => s.route);
  const routeLoading = useRouteStore((s) => s.isLoading);
  const error = useRouteStore((s) => s.error);
  const loadDestinations = useRouteStore((s) => s.loadDestinations);
  const loadDestinationsUnless = useRouteStore((s) => s.loadDestinationsUnless);
  const selectDestination = useRouteStore((s) => s.selectDestination);
  const resetSelection = useRouteStore((s) => s.resetSelection);
  const hazards = useHazardStore((s) => s.hazards);
  const loadHazardsUnless = useHazardStore((s) => s.loadUnless);
  const showPlannedRoute = useNavigationStore((s) => s.showPlannedRoute);
  const [query, setQuery] = useState('');

  useEffect(() => {
    void loadDestinationsUnless((state) => state.destinations.length > 0 || state.isLoading);
    void loadHazardsUnless((state) => state.hasLoaded || state.hazards.length > 0 || state.isLoading);
  }, [loadDestinationsUnless, loadHazardsUnless]);

  const selectedDestination: Destination | null = selected;
  // Routes start where the driver really is.
  const { requireFix, fix } = useRouteOrigin();
  const placeSearch = usePlaceSearch(query, fix);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const routeFrom = useCallback(
    async (destination: Destination) => {
      const from = await requireFix();
      if (from === null) {
        setLocationError(NO_LOCATION_FOR_ROUTE);
        return;
      }
      setLocationError(null);
      await selectDestination(destination, from);
    },
    [requireFix, selectDestination],
  );

  const suggestions = useMemo<Destination[]>(() => {
    const q = query.trim().toLowerCase();
    if (q.length === 0) return [];
    const catalog = destinations
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) || item.area.toLowerCase().includes(q),
      )
      .slice(0, SUGGESTION_LIMIT);
    // Then any real place in Egypt from the live search.
    const live = placeSearch.results.filter((place) => !catalog.some((item) => item.id === place.id));
    return [...catalog, ...live];
  }, [destinations, query, placeSearch.results]);

  const activeHazards = useMemo(
    () => hazards.filter((hazard) => !isHazardExpired(hazard, new Date())),
    [hazards],
  );

  // Only cameras in the route's box can be along it. The route shows once they
  // are known, so the summary never reads "nothing on the way" ahead of them.
  const routeCameras = useAsyncResult(fetchedRoute, (current) =>
    findInBounds(routeAlertBounds(current.points)).catch(() => []),
  );
  const route = routeCameras.value === null ? null : fetchedRoute;
  const isLoading = routeLoading || routeCameras.pending;

  const alerts = useMemo<RouteAlert[]>(
    () =>
      route === null ? [] : getAlertsAlongRoute(route.points, routeCameras.value ?? [], activeHazards),
    [route, routeCameras.value, activeHazards],
  );

  const onQueryChange = useCallback(
    (text: string) => {
      setQuery(text);
      if (selected !== null) {
        resetSelection();
      }
    },
    [selected, resetSelection],
  );

  const chooseDestination = useCallback(
    (id: string) => {
      const destination = suggestions.find((item) => item.id === id) ?? destinations.find((item) => item.id === id);
      if (destination === undefined) return;
      setQuery('');
      void routeFrom(destination);
    },
    [suggestions, destinations, routeFrom],
  );

  const retry = useCallback(() => {
    if (error !== null && selected !== null) {
      void routeFrom(selected);
      return;
    }
    void loadDestinations();
  }, [error, selected, routeFrom, loadDestinations]);

  const startDrive = useCallback(() => {
    // Hand the chosen route to the Drive map before switching to it.
    showPlannedRoute(fetchedRoute?.points ?? null);
    router.navigate('/drive');
  }, [fetchedRoute, showPlannedRoute]);

  const startHeading =
    route !== null && route.points.length >= START_MARKER_MIN_POINTS
      ? bearingDeg(route.points[0], route.points[1])
      : 0;


  return {
    isLoading,
    error: linkError ?? locationError ?? error,
    retry,
    query,
    toValue: query.length > 0 ? query : (selectedDestination?.name ?? ''),
    suggestions,
    searchNotice: placeSearch.error ?? (placeSearch.searching ? 'Searching places…' : null),
    selectedDestination,
    route,
    routeFrame: route === null ? null : fitRouteRegion(route.points),
    startHeading,
    startMarkerMinPoints: START_MARKER_MIN_POINTS,
    summaryLine:
      route === null
        ? null
        : `${formatDistance(route.distanceM)} · ${formatDuration(route.durationS)}${route.estimated === true ? ' · estimated' : ''}`,
    countsLine:
      route === null
        ? null
        : describeRouteAlerts(alerts),
    alerts,
    alertsEmpty: route !== null && !isLoading && error === null && alerts.length === 0,
    onQueryChange,
    chooseDestination,
    startDrive,
    openInGoogleMaps: () => {
      if (selectedDestination === null) return;
      setLinkError(null);
      void openInGoogleMaps(selectedDestination, fix).then(setLinkError);
    },
  };
}
