import type { SupabaseClient } from '@supabase/supabase-js';
import type { Destination } from '../../entities';
import type { RecentDestinationRepository } from '../recent-destination-repository';
import { userFacingError } from './userFacingError';

const LOAD_ERROR = 'Could not load your recent destinations';
const SAVE_ERROR = 'Could not save this destination to your recents';
// The database trims each driver's list to this many.
const MAX_RECENT = 5;

type RecentRow = { destination_id: string; name: string; area: string; lat: number; lng: number };

// public.recent_destinations: each row keeps its own copy of the place, since
// recents can be catalog entries or places found by search.
export class SupabaseRecentDestinationRepository implements RecentDestinationRepository {
  constructor(
    private readonly client: SupabaseClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(userId: string): Promise<Destination[]> {
    const { data, error } = await this.client
      .from('recent_destinations')
      .select('destination_id, name, area, lat, lng')
      .eq('user_id', userId)
      .order('used_at', { ascending: false })
      .limit(MAX_RECENT)
      .returns<RecentRow[]>();
    if (error !== null) throw userFacingError(error, LOAD_ERROR);
    return (data ?? []).map((row) => ({ id: row.destination_id, name: row.name, area: row.area, lat: row.lat, lng: row.lng }));
  }

  async remember(userId: string, destination: Destination): Promise<void> {
    const { error } = await this.client.from('recent_destinations').upsert(
      {
        user_id: userId,
        destination_id: destination.id,
        name: destination.name,
        area: destination.area,
        lat: destination.lat,
        lng: destination.lng,
        used_at: this.now().toISOString(),
      },
      { onConflict: 'user_id,destination_id' },
    );
    if (error !== null) throw userFacingError(error, SAVE_ERROR);
  }
}
