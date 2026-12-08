import type { SupabaseClient } from '@supabase/supabase-js';
import type { Hazard, HazardType } from '../../entities';
import type { HazardRepository, ReportHazardInput } from '../hazard-repository';
import { FriendlyError, userFacingError } from './userFacingError';

export const SIGN_IN_TO_REPORT = 'Sign in to report hazards';
export const SIGN_IN_TO_VOTE = 'Sign in to vote on reports';
const LOAD_ERROR = 'Could not load hazard reports — try again';
const REPORT_ERROR = "Couldn't send report — try again";
const VOTE_ERROR = "Couldn't save your vote — try again";
const GONE_MESSAGE = 'This report is no longer available';

// The four types public.hazards accepts.
const HAZARD_TYPES: readonly HazardType[] = ['accident', 'pothole', 'checkpoint', 'flooding'];

const HAZARD_COLUMNS = 'id, type, lat, lng, heading, reported_by, created_at, expires_at, confirmations, denials, status';

export type HazardRow = {
  id: string;
  type: HazardType;
  lat: number;
  lng: number;
  heading: number | null;
  reported_by: string | null;
  created_at: string;
  expires_at: string;
  confirmations: number;
  denials: number;
  status: 'active' | 'expired';
};

export function rowToHazard(row: HazardRow): Hazard {
  return {
    id: row.id,
    type: row.type,
    lat: row.lat,
    lng: row.lng,
    heading: row.heading,
    reportedBy: row.reported_by ?? '',
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    confirmations: row.confirmations,
    denials: row.denials,
    status: row.status,
  };
}

// A whole degree in 0–359 (hazards.heading's check), or null when unknown.
export function headingDegrees(heading: number): number | null {
  if (!Number.isFinite(heading)) return null;
  return ((Math.round(heading) % 360) + 360) % 360;
}

// Community hazard reports on public.hazards / active_hazards and the driver's
// votes on public.hazard_votes. Reading and writing need a signed-in driver
// (row-level security); a guest sees no reports instead of an error. The
// database stamps the reporter, the expiry and the counts.
export class SupabaseHazardRepository implements HazardRepository {
  constructor(private readonly client: SupabaseClient) {}

  async getActive(): Promise<Hazard[]> {
    if ((await this.signedInUserId()) === null) return [];
    const { data, error } = await this.client
      .from('active_hazards')
      .select(HAZARD_COLUMNS)
      .order('created_at', { ascending: true })
      .returns<HazardRow[]>();
    if (error !== null) throw userFacingError(error, LOAD_ERROR);
    return (data ?? []).map(rowToHazard);
  }

  async report(input: ReportHazardInput): Promise<Hazard> {
    if ((await this.signedInUserId()) === null) throw new FriendlyError(SIGN_IN_TO_REPORT);
    if (!HAZARD_TYPES.includes(input.type)) throw new FriendlyError('That hazard type cannot be reported');
    const { data, error } = await this.client
      .from('hazards')
      .insert({ type: input.type, lat: input.lat, lng: input.lng, heading: headingDegrees(input.heading) })
      .select(HAZARD_COLUMNS)
      .single<HazardRow>();
    if (error !== null || data === null) throw userFacingError(error, REPORT_ERROR);
    return rowToHazard(data);
  }

  async vote(hazardId: string, stillThere: boolean): Promise<Hazard> {
    const userId = await this.signedInUserId();
    if (userId === null) throw new FriendlyError(SIGN_IN_TO_VOTE);
    const { error } = await this.client.from('hazard_votes').insert({ hazard_id: hazardId, still_there: stillThere });
    if (error !== null) {
      // Already voted: change the answer. Drivers may update only still_there,
      // never which hazard or voter a vote belongs to, so this is no upsert.
      if (error.code !== '23505') throw userFacingError(error, error.code === '23503' ? GONE_MESSAGE : VOTE_ERROR);
      const { error: updateError } = await this.client
        .from('hazard_votes')
        .update({ still_there: stillThere })
        .eq('hazard_id', hazardId)
        .eq('user_id', userId);
      if (updateError !== null) throw userFacingError(updateError, VOTE_ERROR);
    }
    return this.fetchHazard(hazardId);
  }

  async withdrawVote(hazardId: string): Promise<Hazard> {
    const userId = await this.signedInUserId();
    if (userId === null) throw new FriendlyError(SIGN_IN_TO_VOTE);
    const { error } = await this.client.from('hazard_votes').delete().eq('hazard_id', hazardId).eq('user_id', userId);
    if (error !== null) throw userFacingError(error, VOTE_ERROR);
    return this.fetchHazard(hazardId);
  }

  // From hazards, not active_hazards: a vote can expire the report it was on.
  private async fetchHazard(hazardId: string): Promise<Hazard> {
    const { data, error } = await this.client
      .from('hazards')
      .select(HAZARD_COLUMNS)
      .eq('id', hazardId)
      .maybeSingle<HazardRow>();
    if (error !== null) throw userFacingError(error, VOTE_ERROR);
    if (data === null) throw new FriendlyError(GONE_MESSAGE);
    return rowToHazard(data);
  }

  private async signedInUserId(): Promise<string | null> {
    const { data } = await this.client.auth.getSession();
    return data.session?.user.id ?? null;
  }
}
