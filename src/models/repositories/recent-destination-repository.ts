import type { Destination } from '../entities';

// A signed-in driver's recently chosen destinations, kept with their account.
// The account keeps the newest 5.
export interface RecentDestinationRepository {
  // Newest first.
  list(userId: string): Promise<Destination[]>;
  // Records a choice now (moving an existing entry to the top).
  remember(userId: string, destination: Destination): Promise<void>;
}
