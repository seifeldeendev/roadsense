import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Destination, LatLng, PlannedRoute, RouteAlert } from '@/models/entities';
import { haversineDistanceM } from '@/models/logic/drive/geo';
import { describeRouteAlerts, getAlertsAlongRoute, routeAlertBounds } from '@/models/logic/routes/getAlertsAlongRoute';
import { formatDistance, formatDuration } from '@/viewmodels/shared/format';
import { useAsyncResult } from '@/viewmodels/shared/useAsyncResult';
import { useStores } from '@/models/di/DependenciesProvider';
import { NO_LOCATION_FOR_ROUTE, useRouteOrigin } from '@/viewmodels/shared/useRouteOrigin';
import { usePinLabel } from './plannerHooks';
import { openInGoogleMaps } from '@/viewmodels/shared/openInGoogleMaps';
import { usePlaceSearch } from '@/viewmodels/shared/usePlaceSearch';

export type PlannerMode = 'idle' | 'search' | 'pin' | 'route';
export type PlaceItem = Destination & { distanceLabel: string };
export type PlaceSection = { title: string; kind: 'recent' | 'place'; data: PlaceItem[] };

export type TripPlannerViewModel = {
  mode: PlannerMode;
  query: string;
  setQuery: (text: string) => void;
  originLabel: string;
  sections: PlaceSection[];
  // Under the results while live search runs or when it failed (offline…).
  searchNotice: string | null;
  // A few one-tap destinations for the home screen: recent first, then nearest.
  quickPlaces: PlaceItem[];
  pinLabel: string;
  isRouting: boolean;
  routeError: string | null;
  destination: Destination | null;
  route: PlannedRoute | null;
  durationLabel: string;
  detailLabel: string;
  alerts: RouteAlert[];
  openSearch: () => void;
  openPin: () => void;
  onPinMove: (center: LatLng) => void;
  confirmPin: () => void;
  choose: (place: Destination) => void;
  back: () => void;
  close: () => void;
  // Hands the chosen destination to Google Maps.
  openInGoogleMaps: () => void;
};

const SUGGESTION_COUNT = 6;
const QUICK_PLACE_COUNT = 3;

export function useTripPlannerViewModel(): TripPlannerViewModel {
  const { useCameraStore, useHazardStore, useNavigationStore, useRouteStore } = useStores();
  const routeOrigin = useRouteOrigin();
  const [locationError, setLocationError] = useState<string | null>(null);
  const [mode, setMode] = useState<PlannerMode>('idle');
  const [query, setQuery] = useState('');
  const [pinCenter, setPinCenter] = useState<LatLng | null>(null);
  const { destinations, recent, selected, route: fetchedRoute, isLoading, error } = useRouteStore();
  const loadDestinationsUnless = useRouteStore((s) => s.loadDestinationsUnless);
  const selectDestination = useRouteStore((s) => s.selectDestination);
  const resetSelection = useRouteStore((s) => s.resetSelection);
  const findInBounds = useCameraStore((s) => s.findInBounds);
  // Only cameras in the route's box can be along it. The summary waits for them,
  // so it never reads "nothing on the way" ahead of them.
  const routeCameras = useAsyncResult(fetchedRoute, (current) =>
    findInBounds(routeAlertBounds(current.points)).catch(() => []),
  );
  const route = routeCameras.value === null ? null : fetchedRoute;
  const showPlannedRoute = useNavigationStore((s) => s.showPlannedRoute);
  const hazards = useHazardStore((s) => s.hazards);

  // Distances are measured from the phone's position (central Cairo before the first fix).
  const origin: LatLng = routeOrigin.reference;
  const originLabel = routeOrigin.label;
  const requireFix = routeOrigin.requireFix;
  const placeSearch = usePlaceSearch(query, routeOrigin.fix);
  const geoResults = placeSearch.results;
  const [linkError, setLinkError] = useState<string | null>(null);
  const pinLabel = usePinLabel(mode === 'pin' ? pinCenter : null);

  useEffect(() => {
    void loadDestinationsUnless((state) => state.destinations.length > 0);
  }, [loadDestinationsUnless]);

  // Only a route chosen here is drawn on the Drive map (Route Preview shares the
  // store), and only real changes count, so mounting doesn't wipe a queued replay.
  const shownRoute = useRef<PlannedRoute | null>(null);
  useEffect(() => {
    const own = mode === 'route' ? fetchedRoute : null;
    if (own === shownRoute.current) return;
    shownRoute.current = own;
    showPlannedRoute(own?.points ?? null);
  }, [mode, fetchedRoute, showPlannedRoute]);

  const sections = useMemo<PlaceSection[]>(() => {
    const withDistance = (place: Destination): PlaceItem => ({
      ...place,
      distanceLabel: formatDistance(haversineDistanceM(origin, place)),
    });
    const q = query.trim().toLowerCase();
    if (q.length === 0) {
      const nearest = [...destinations]
        .sort((a, b) => haversineDistanceM(origin, a) - haversineDistanceM(origin, b))
        .slice(0, SUGGESTION_COUNT);
      return [
        { title: 'Recent', kind: 'recent' as const, data: recent.map(withDistance) },
        { title: 'Suggestions', kind: 'place' as const, data: nearest.map(withDistance) },
      ].filter((section) => section.data.length > 0);
    }
    const matches = destinations.filter(
      (place) => place.name.toLowerCase().includes(q) || place.area.toLowerCase().includes(q),
    );
    const live = geoResults.filter((place) => !matches.some((match) => match.id === place.id));
    return [{ title: 'Results', kind: 'place' as const, data: [...matches, ...live].map(withDistance) }].filter(
      (section) => section.data.length > 0,
    );
  }, [query, destinations, recent, geoResults, origin]);

  const quickPlaces = useMemo<PlaceItem[]>(() => {
    const nearest = [...destinations].sort((a, b) => haversineDistanceM(origin, a) - haversineDistanceM(origin, b));
    const picks = [...recent, ...nearest.filter((place) => !recent.some((r) => r.id === place.id))];
    return picks
      .slice(0, QUICK_PLACE_COUNT)
      .map((place) => ({ ...place, distanceLabel: formatDistance(haversineDistanceM(origin, place)) }));
  }, [destinations, recent, origin]);

  const choose = useCallback(
    (place: Destination) => {
      setQuery('');
      setMode('route');
      void (async () => {
        // A route must start where the driver is: fetch a fix if none has arrived yet.
        const from = await requireFix();
        if (from === null) {
          setLocationError(NO_LOCATION_FOR_ROUTE);
          return;
        }
        setLocationError(null);
        await selectDestination(place, from);
      })();
    },
    [requireFix, selectDestination],
  );

  const confirmPin = useCallback(() => {
    const center = pinCenter ?? origin;
    const [name, area] = pinLabel.includes(' · ') ? pinLabel.split(' · ') : [pinLabel, ''];
    choose({ id: `pin-${center.lat.toFixed(5)},${center.lng.toFixed(5)}`, name, area, ...center });
  }, [pinCenter, pinLabel, origin, choose]);

  const close = useCallback(() => {
    setMode('idle');
    setQuery('');
    resetSelection();
  }, [resetSelection]);

  const alerts = useMemo(
    () => (route === null ? [] : getAlertsAlongRoute(route.points, routeCameras.value ?? [], hazards)),
    [route, routeCameras.value, hazards],
  );

  return {
    mode,
    query,
    setQuery,
    originLabel,
    sections,
    searchNotice: placeSearch.error ?? (placeSearch.searching ? 'Searching places…' : null),
    quickPlaces,
    pinLabel,
    isRouting: (isLoading || routeCameras.pending) && selected !== null && route === null,
    routeError: linkError ?? locationError ?? error,
    destination: selected,
    route,
    durationLabel: route === null ? '' : formatDuration(route.durationS),
    detailLabel:
      route === null
        ? ''
        : `${route.estimated === true ? 'Estimated · ' : ''}${formatDistance(route.distanceM)} · ${describeRouteAlerts(alerts)}`,
    alerts,
    openSearch: () => setMode('search'),
    openPin: () => {
      setPinCenter(origin);
      setMode('pin');
    },
    onPinMove: setPinCenter,
    confirmPin,
    choose,
    back: () => setMode((current) => (current === 'pin' ? 'search' : 'idle')),
    close,
    openInGoogleMaps: () => {
      if (selected === null) return;
      setLinkError(null);
      void openInGoogleMaps(selected, routeOrigin.fix).then(setLinkError);
    },
  };
}
