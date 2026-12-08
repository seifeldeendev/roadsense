import type { SupabaseClient } from '@supabase/supabase-js';
import type { AlertKind, Trip } from '../../entities';
import type { TripRepository } from '../trip-repository';
import { FriendlyError, userFacingError } from './userFacingError';

export const SIGN_IN_TO_SAVE_TRIPS = 'Sign in to save your trips';
const LOAD_ERROR = 'Could not load your trips — try again';
const SAVE_ERROR = 'Could not save this trip — try again';

const TRIP_COLUMNS =
  'id, started_at, ended_at, distance_m, duration_s, max_speed_kmh, avg_speed_kmh, over_limit_count, ' +
  'trip_points (seq, recorded_at, lat, lng, speed_kmh, heading, limit_kmh), ' +
  'trip_alerts (seq, fired_at, kind, ref_id, distance_m)';

type TripPointRow = {
  seq: number;
  recorded_at: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  heading: number;
  limit_kmh: number;
};

type TripAlertRow = { seq: number; fired_at: string; kind: AlertKind; ref_id: string; distance_m: number };

export type TripRow = {
  id: string;
  started_at: string;
  ended_at: string;
  distance_m: number;
  duration_s: number;
  max_speed_kmh: number;
  avg_speed_kmh: number;
  over_limit_count: number;
  trip_points: TripPointRow[] | null;
  trip_alerts: TripAlertRow[] | null;
};

const bySeq = (a: { seq: number }, b: { seq: number }) => a.seq - b.seq;

export function rowToTrip(row: TripRow): Trip {
  return {
    id: row.id,
    startedAt: Date.parse(row.started_at),
    endedAt: Date.parse(row.ended_at),
    distanceM: row.distance_m,
    durationS: row.duration_s,
    maxSpeedKmh: row.max_speed_kmh,
    avgSpeedKmh: row.avg_speed_kmh,
    overLimitCount: row.over_limit_count,
    points: [...(row.trip_points ?? [])].sort(bySeq).map((point) => ({
      ts: Date.parse(point.recorded_at),
      lat: point.lat,
      lng: point.lng,
      speedKmh: point.speed_kmh,
      heading: point.heading,
      limitKmh: point.limit_kmh,
    })),
    alerts: [...(row.trip_alerts ?? [])].sort(bySeq).map((alert) => ({
      ts: Date.parse(alert.fired_at),
      kind: alert.kind,
      refId: alert.ref_id,
      distanceM: alert.distance_m,
    })),
  };
}

// Recorded drives on public.trips, trip_points and trip_alerts, visible only to
// their driver (row-level security). A drive is saved through save_trip(), one
// transaction for the trip, its points and its alerts, in driving order.
export class SupabaseTripRepository implements TripRepository {
  constructor(private readonly client: SupabaseClient) {}

  async list(): Promise<Trip[]> {
    if (!(await this.isSignedIn())) return [];
    const { data, error } = await this.client
      .from('trips')
      .select(TRIP_COLUMNS)
      .order('started_at', { ascending: false })
      .returns<TripRow[]>();
    if (error !== null) throw userFacingError(error, LOAD_ERROR);
    return (data ?? []).map(rowToTrip);
  }

  async getById(id: string): Promise<Trip | undefined> {
    if (!(await this.isSignedIn())) return undefined;
    const { data, error } = await this.client.from('trips').select(TRIP_COLUMNS).eq('id', id).maybeSingle<TripRow>();
    if (error !== null) throw userFacingError(error, LOAD_ERROR);
    return data === null ? undefined : rowToTrip(data);
  }

  async save(trip: Trip): Promise<Trip> {
    if (!(await this.isSignedIn())) throw new FriendlyError(SIGN_IN_TO_SAVE_TRIPS);
    const { data, error } = await this.client.rpc('save_trip', { trip });
    if (error !== null || typeof data !== 'string') throw userFacingError(error, SAVE_ERROR);
    return { ...trip, id: data };
  }

  private async isSignedIn(): Promise<boolean> {
    const { data } = await this.client.auth.getSession();
    return data.session !== null;
  }
}
