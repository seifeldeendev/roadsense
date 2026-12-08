import type { Hazard, HazardType } from '../entities';

export interface ReportHazardInput {
  type: HazardType;
  lat: number;
  lng: number;
  heading: number;
}

export interface HazardRepository {
  // Reports still active and in time. Signed-out drivers get an empty list.
  getActive(): Promise<Hazard[]>;
  report(input: ReportHazardInput): Promise<Hazard>;
  // Casts the driver's vote, or changes it; returns the hazard with its new counts.
  vote(hazardId: string, stillThere: boolean): Promise<Hazard>;
  // Takes the driver's vote back; returns the hazard with its new counts.
  withdrawVote(hazardId: string): Promise<Hazard>;
}
