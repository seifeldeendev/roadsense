import type { Destination, LatLng, PlannedRoute } from '../../entities';
import { estimateRoute } from '../../logic/routes/estimateRoute';
import type { RouteRepository } from '../route-repository';

// The planner's destination catalog as shipped with the app (the same places,
// in the same order, as public.destinations), so it works with no connection.
export const BUNDLED_DESTINATIONS: readonly Destination[] = [
  { id: 'dest-city-stars', name: 'City Stars', area: 'Nasr City', lat: 30.0732, lng: 31.3482 },
  { id: 'dest-cfc', name: 'Cairo Festival City', area: 'New Cairo', lat: 30.023, lng: 31.4055 },
  { id: 'dest-tahrir', name: 'Tahrir Square', area: 'Downtown', lat: 30.0444, lng: 31.2357 },
  { id: 'dest-airport', name: 'Cairo Airport Terminal 3', area: 'Heliopolis', lat: 30.1115, lng: 31.4078 },
  { id: 'dest-bue', name: 'BUE El Shorouk', area: 'El Shorouk City', lat: 30.5877, lng: 31.7129 },
  { id: 'dest-mall-of-egypt', name: 'Mall of Egypt', area: '6th of October City', lat: 29.9727, lng: 31.0166 },
  { id: 'dest-zamalek', name: 'Cairo Tower', area: 'Zamalek', lat: 30.0459, lng: 31.2243 },
  { id: 'dest-maadi', name: 'Road 9', area: 'Maadi', lat: 29.9602, lng: 31.2569 },
  { id: 'dest-giza', name: 'Giza Pyramids', area: 'Al Haram, Giza', lat: 29.9792, lng: 31.1342 },
  { id: 'dest-cairo-uni', name: 'Cairo University', area: 'Giza', lat: 30.0276, lng: 31.2101 },
];

// Routing with no connection: the bundled catalog, and a road-adjusted
// straight-line estimate (marked estimated) when no directions service answers.
export class OfflineRouteRepository implements RouteRepository {
  async getDestinations(): Promise<Destination[]> {
    return BUNDLED_DESTINATIONS.map((destination) => ({ ...destination }));
  }

  async getRoute(destination: Destination, from: LatLng): Promise<PlannedRoute> {
    return estimateRoute(destination.id, from, destination);
  }
}
