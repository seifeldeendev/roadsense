import type { SupabaseClient } from '@supabase/supabase-js';
import type { Destination, LatLng, PlannedRoute } from '../../entities';
import type { RouteRepository } from '../route-repository';

type DestinationRow = { id: string; name: string; area: string; lat: number; lng: number };

// The planner's destinations from the public catalog (public.destinations,
// readable by guests too), in catalog order. Routing stays with `routes`; when
// the catalog cannot be reached it falls back to the bundled list, so the
// planner also works offline.
export class SupabaseDestinationCatalog implements RouteRepository {
  constructor(
    private readonly client: SupabaseClient,
    private readonly routes: RouteRepository,
  ) {}

  async getDestinations(): Promise<Destination[]> {
    try {
      const { data, error } = await this.client
        .from('destinations')
        .select('id, name, area, lat, lng')
        .order('sort_order', { ascending: true })
        .returns<DestinationRow[]>();
      if (error === null && data !== null && data.length > 0) {
        return data.map((row) => ({ id: row.id, name: row.name, area: row.area, lat: row.lat, lng: row.lng }));
      }
    } catch {
      // Offline: the bundled list below.
    }
    return this.routes.getDestinations();
  }

  getRoute(destination: Destination, from: LatLng): Promise<PlannedRoute> {
    return this.routes.getRoute(destination, from);
  }
}
