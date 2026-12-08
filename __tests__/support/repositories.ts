import type {
  Destination,
  Hazard,
  Settings,
  Trip,
} from '../../src/models/entities';
import type {
  HazardRepository,
  RecentDestinationRepository,
  ReportHazardInput,
  SettingsRepository,
  TripRepository,
} from '../../src/models/repositories';
import { applyVote } from '../../src/models/logic/hazards/applyVote';
import { isHazardExpired } from '../../src/models/logic/hazards/isHazardExpired';
import { HAZARD_TTL_MS } from '../../src/models/utils/constants';
import { MOCK_HAZARDS } from './hazards';
import { MOCK_TRIPS } from './trips';

const REPO_DELAY_MS = 400;

const delay = (): Promise<void> =>
  new Promise<void>((resolve) => setTimeout(resolve, REPO_DELAY_MS));

export class MockHazardRepository implements HazardRepository {
  private items: Hazard[];
  // This driver's vote per hazard, so a vote can be changed or taken back.
  private readonly votes = new Map<string, boolean>();

  constructor(initial: Hazard[] = MOCK_HAZARDS) {
    this.items = initial.map((hazard) => ({ ...hazard }));
  }

  async getActive(): Promise<Hazard[]> {
    await delay();
    return this.items
      .filter((hazard) => hazard.status === 'active')
      .map((hazard) => ({ ...hazard }));
  }

  async report(input: ReportHazardInput): Promise<Hazard> {
    await delay();
    const now = new Date();
    const hazard: Hazard = {
      id: `hz-${input.type}-${now.getTime()}`,
      type: input.type,
      lat: input.lat,
      lng: input.lng,
      heading: input.heading,
      reportedBy: 'driver',
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + HAZARD_TTL_MS[input.type]).toISOString(),
      confirmations: 0,
      denials: 0,
      status: 'active',
    };
    this.items.push(hazard);
    return { ...hazard };
  }

  async vote(hazardId: string, stillThere: boolean): Promise<Hazard> {
    await delay();
    const index = this.indexOf(hazardId);
    // A changed vote first takes the old one back, as the database recount does.
    const previous = this.votes.get(hazardId);
    const base = previous === undefined ? this.items[index] : unvote(this.items[index], previous);
    this.items[index] = applyVote(base, stillThere, new Date());
    this.votes.set(hazardId, stillThere);
    return { ...this.items[index] };
  }

  async withdrawVote(hazardId: string): Promise<Hazard> {
    await delay();
    const index = this.indexOf(hazardId);
    const previous = this.votes.get(hazardId);
    if (previous !== undefined) {
      this.items[index] = unvote(this.items[index], previous);
      this.votes.delete(hazardId);
    }
    return { ...this.items[index] };
  }

  private indexOf(hazardId: string): number {
    const index = this.items.findIndex((hazard) => hazard.id === hazardId);
    if (index === -1) {
      throw new Error('This report is no longer available');
    }
    return index;
  }
}

// The hazard as it was before one of this driver's votes.
function unvote(hazard: Hazard, stillThere: boolean): Hazard {
  const confirmations = stillThere ? Math.max(0, hazard.confirmations - 1) : hazard.confirmations;
  const denials = stillThere ? hazard.denials : Math.max(0, hazard.denials - 1);
  const reopened = { ...hazard, confirmations, denials, status: 'active' as const };
  return isHazardExpired(reopened, new Date()) ? { ...reopened, status: 'expired' } : reopened;
}

export class MockTripRepository implements TripRepository {
  // Drives saved in this session, newest first, ahead of the sample trips.
  private readonly saved: Trip[] = [];

  async list(): Promise<Trip[]> {
    await delay();
    return [...this.saved, ...MOCK_TRIPS].map(cloneTrip);
  }

  async getById(id: string): Promise<Trip | undefined> {
    await delay();
    const trip = [...this.saved, ...MOCK_TRIPS].find((candidate) => candidate.id === id);
    return trip === undefined ? undefined : cloneTrip(trip);
  }

  async save(trip: Trip): Promise<Trip> {
    const saved = cloneTrip({ ...trip, id: `trip-${trip.startedAt}` });
    this.saved.unshift(saved);
    return cloneTrip(saved);
  }
}

function cloneTrip(trip: Trip): Trip {
  return {
    ...trip,
    points: [...trip.points],
    alerts: [...trip.alerts],
  };
}

// Account settings held in memory, per user, for tests and builds without Supabase.
export class MockSettingsRepository implements SettingsRepository {
  private readonly byUser = new Map<string, Settings>();

  async load(userId: string): Promise<Settings | null> {
    const saved = this.byUser.get(userId);
    return saved === undefined ? null : { ...saved };
  }

  async save(userId: string, settings: Settings): Promise<void> {
    this.byUser.set(userId, { ...settings });
  }
}

// Recent destinations held in memory, per user, newest first (5 kept).
export class MockRecentDestinationRepository implements RecentDestinationRepository {
  private readonly byUser = new Map<string, Destination[]>();

  async list(userId: string): Promise<Destination[]> {
    return (this.byUser.get(userId) ?? []).map((destination) => ({ ...destination }));
  }

  async remember(userId: string, destination: Destination): Promise<void> {
    const others = (this.byUser.get(userId) ?? []).filter((item) => item.id !== destination.id);
    this.byUser.set(userId, [{ ...destination }, ...others].slice(0, 5));
  }
}
