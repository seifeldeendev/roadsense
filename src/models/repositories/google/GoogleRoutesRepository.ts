import type { Destination, LatLng, PlannedRoute } from '../../entities';
import { decodePolyline } from '../../logic/routes/decodePolyline';
import type { RouteRepository } from '../route-repository';
import { postGoogle, type FetchJson } from './googleFetch';

// Routes API computeRoutes: https://developers.google.com/maps/documentation/routes/compute_route_directions
export const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
export const ROUTES_FIELD_MASK = 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline';

type RoutesResponse = {
  routes?: { distanceMeters?: number; duration?: string; polyline?: { encodedPolyline?: string } }[];
};

const waypoint = (point: LatLng) => ({ location: { latLng: { latitude: point.lat, longitude: point.lng } } });

export function routesRequestBody(from: LatLng, to: LatLng) {
  return {
    origin: waypoint(from),
    destination: waypoint(to),
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_AWARE',
    computeAlternativeRoutes: false,
    languageCode: 'en',
    units: 'METRIC',
  };
}

// "1234s" → 1234
export function parseDurationS(duration: string | undefined): number | null {
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration ?? '');
  return match === null ? null : Math.round(Number(match[1]));
}

// Driving routes with live traffic ETA from the Google Routes API. Offline, or
// when Google refuses, the fallback (OSRM, then the offline estimate) plans it.
export class GoogleRoutesRepository implements RouteRepository {
  constructor(
    private readonly fetchJson: FetchJson,
    private readonly apiKey: string,
    private readonly fallback: RouteRepository,
  ) {}

  getDestinations(): Promise<Destination[]> {
    return this.fallback.getDestinations();
  }

  async getRoute(destination: Destination, from: LatLng): Promise<PlannedRoute> {
    try {
      const body = (await postGoogle(
        this.fetchJson,
        ROUTES_URL,
        this.apiKey,
        ROUTES_FIELD_MASK,
        routesRequestBody(from, destination),
      )) as RoutesResponse | null;
      const best = body?.routes?.[0];
      const points = decodePolyline(best?.polyline?.encodedPolyline ?? '');
      const durationS = parseDurationS(best?.duration);
      if (best === undefined || points.length < 2 || durationS === null || typeof best.distanceMeters !== 'number') {
        throw new Error('No route');
      }
      return { destinationId: destination.id, points, distanceM: Math.round(best.distanceMeters), durationS };
    } catch {
      return this.fallback.getRoute(destination, from);
    }
  }
}
