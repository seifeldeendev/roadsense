import type { Trip } from '../entities';

export interface TripRepository {
  // The driver's trips, newest first. Signed-out drivers have none.
  list(): Promise<Trip[]>;
  getById(id: string): Promise<Trip | undefined>;
  // Saves a finished drive with its points and alerts; returns it with its saved id.
  save(trip: Trip): Promise<Trip>;
}
