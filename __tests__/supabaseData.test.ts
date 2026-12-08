import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Destination, Hazard, Trip, TripPoint, UpcomingAlert, User } from '../src/models/entities';
import { buildTripFromDrive } from '../src/models/logic/trips/buildTripFromDrive';
import type { AuthRepository, RouteRepository } from '../src/models/repositories';
import {
  MockHazardRepository,
  MockRecentDestinationRepository,
  MockTripRepository,
} from './support/repositories';
import { SupabaseDestinationCatalog } from '../src/models/repositories/supabase/SupabaseDestinationCatalog';
import {
  headingDegrees,
  SIGN_IN_TO_REPORT,
  SIGN_IN_TO_VOTE,
  SupabaseHazardRepository,
  type HazardRow,
} from '../src/models/repositories/supabase/SupabaseHazardRepository';
import { SupabaseRecentDestinationRepository } from '../src/models/repositories/supabase/SupabaseRecentDestinationRepository';
import {
  rowToTrip,
  SIGN_IN_TO_SAVE_TRIPS,
  SupabaseTripRepository,
  type TripRow,
} from '../src/models/repositories/supabase/SupabaseTripRepository';
import { syncAccountData } from '../src/models/stores/accountSync';
import { createDriveStore } from '../src/models/stores/useDriveStore';
import { createHazardStore } from '../src/models/stores/useHazardStore';
import { createRouteStore } from '../src/models/stores/useRouteStore';
import { createSessionStore } from '../src/models/stores/useSessionStore';
import { createTripStore } from '../src/models/stores/useTripStore';
import { memoryStorage } from '../test-support/memoryStorage';

// ---------------------------------------------------------------------------
// A fake supabase-js client: every query is recorded as a list of operations
// and answered by `respond(table, ops)`.
// ---------------------------------------------------------------------------
type Op = [string, ...unknown[]];
type Query = { table: string; ops: Op[] };
type Answer = { data: unknown; error: unknown };

function fakeSupabase(options: {
  signedInAs?: string | null;
  respond?: (query: Query) => Answer;
  rpc?: (name: string, args: unknown) => Answer;
}) {
  const queries: Query[] = [];
  const rpcCalls: [string, unknown][] = [];
  const respond = options.respond ?? (() => ({ data: null, error: null }));

  const from = (table: string) => {
    const query: Query = { table, ops: [] };
    queries.push(query);
    const builder: Record<string, unknown> = {};
    for (const name of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'order', 'limit', 'returns']) {
      builder[name] = (...args: unknown[]) => {
        query.ops.push([name, ...args]);
        return builder;
      };
    }
    builder.single = async () => respond(query);
    builder.maybeSingle = async () => respond(query);
    builder.then = (resolve: (answer: Answer) => void, reject: (error: unknown) => void) => {
      try {
        resolve(respond(query));
      } catch (error) {
        reject(error);
      }
    };
    return builder;
  };

  const session = options.signedInAs ? { user: { id: options.signedInAs } } : null;
  const client = {
    from,
    rpc: async (name: string, args: unknown) => {
      rpcCalls.push([name, args]);
      return options.rpc?.(name, args) ?? { data: null, error: null };
    },
    auth: { getSession: async () => ({ data: { session }, error: null }) },
  } as unknown as SupabaseClient;
  return { client, queries, rpcCalls };
}

const opsOf = (queries: Query[], table: string) => queries.filter((query) => query.table === table).map((q) => q.ops);

const HAZARD_ROW: HazardRow = {
  id: 'hz-1',
  type: 'pothole',
  lat: 30.05,
  lng: 31.24,
  heading: 90,
  reported_by: 'user-1',
  created_at: '2026-12-08T10:00:00Z',
  expires_at: '2026-12-15T10:00:00Z',
  confirmations: 1,
  denials: 0,
  status: 'active',
};

describe('SupabaseHazardRepository', () => {
  it('gives guests an empty list without querying (hazards are signed-in only)', async () => {
    const fake = fakeSupabase({ signedInAs: null });
    await expect(new SupabaseHazardRepository(fake.client).getActive()).resolves.toEqual([]);
    expect(fake.queries).toEqual([]);
  });

  it('reads active_hazards for a signed-in driver', async () => {
    const fake = fakeSupabase({ signedInAs: 'user-1', respond: () => ({ data: [HAZARD_ROW], error: null }) });
    const hazards = await new SupabaseHazardRepository(fake.client).getActive();
    expect(fake.queries[0].table).toBe('active_hazards');
    expect(hazards).toEqual([
      expect.objectContaining({ id: 'hz-1', type: 'pothole', reportedBy: 'user-1', heading: 90, status: 'active' }),
    ]);
  });

  it('asks guests to sign in before reporting or voting', async () => {
    const repo = new SupabaseHazardRepository(fakeSupabase({ signedInAs: null }).client);
    await expect(repo.report({ type: 'accident', lat: 30, lng: 31, heading: 0 })).rejects.toThrow(SIGN_IN_TO_REPORT);
    await expect(repo.vote('hz-1', true)).rejects.toThrow(SIGN_IN_TO_VOTE);
    await expect(repo.withdrawVote('hz-1')).rejects.toThrow(SIGN_IN_TO_VOTE);
  });

  it('reports with only type, position and heading; the database stamps the rest', async () => {
    const fake = fakeSupabase({ signedInAs: 'user-1', respond: () => ({ data: HAZARD_ROW, error: null }) });
    await new SupabaseHazardRepository(fake.client).report({ type: 'pothole', lat: 30.05, lng: 31.24, heading: 361.6 });
    expect(opsOf(fake.queries, 'hazards')[0][0]).toEqual(['insert', { type: 'pothole', lat: 30.05, lng: 31.24, heading: 2 }]);
  });

  it('refuses a type the table does not accept', async () => {
    const repo = new SupabaseHazardRepository(fakeSupabase({ signedInAs: 'user-1' }).client);
    await expect(
      repo.report({ type: 'camera' as unknown as Hazard['type'], lat: 30, lng: 31, heading: 0 }),
    ).rejects.toThrow('That hazard type cannot be reported');
  });

  it('inserts a first vote, then reads the recounted hazard from hazards', async () => {
    const fake = fakeSupabase({
      signedInAs: 'user-1',
      respond: ({ table }) => (table === 'hazards' ? { data: { ...HAZARD_ROW, confirmations: 2 }, error: null } : { data: null, error: null }),
    });
    const hazard = await new SupabaseHazardRepository(fake.client).vote('hz-1', true);
    expect(opsOf(fake.queries, 'hazard_votes')).toEqual([[['insert', { hazard_id: 'hz-1', still_there: true }]]]);
    expect(hazard.confirmations).toBe(2);
  });

  it('changes an existing vote by updating only still_there', async () => {
    const fake = fakeSupabase({
      signedInAs: 'user-1',
      respond: ({ table, ops }) => {
        if (table === 'hazards') return { data: { ...HAZARD_ROW, denials: 1 }, error: null };
        if (ops[0][0] === 'insert') return { data: null, error: { code: '23505', message: 'duplicate key value' } };
        return { data: null, error: null };
      },
    });
    await new SupabaseHazardRepository(fake.client).vote('hz-1', false);
    expect(opsOf(fake.queries, 'hazard_votes')[1]).toEqual([
      ['update', { still_there: false }],
      ['eq', 'hazard_id', 'hz-1'],
      ['eq', 'user_id', 'user-1'],
    ]);
  });

  it('withdraws a vote by deleting only the driver’s own row', async () => {
    const fake = fakeSupabase({
      signedInAs: 'user-1',
      respond: ({ table }) => (table === 'hazards' ? { data: HAZARD_ROW, error: null } : { data: null, error: null }),
    });
    await new SupabaseHazardRepository(fake.client).withdrawVote('hz-1');
    expect(opsOf(fake.queries, 'hazard_votes')[0]).toEqual([
      ['delete'],
      ['eq', 'hazard_id', 'hz-1'],
      ['eq', 'user_id', 'user-1'],
    ]);
  });

  it('shows a friendly message, not the server text, when a read fails', async () => {
    const fake = fakeSupabase({
      signedInAs: 'user-1',
      respond: () => ({ data: null, error: { code: 'XX000', message: 'relation "x" does not exist' } }),
    });
    await expect(new SupabaseHazardRepository(fake.client).getActive()).rejects.toThrow('Could not load hazard reports — try again');
  });

  it('normalizes headings to whole degrees in 0–359', () => {
    expect(headingDegrees(359.6)).toBe(0);
    expect(headingDegrees(-90)).toBe(270);
    expect(headingDegrees(Number.NaN)).toBeNull();
  });
});

describe('MockHazardRepository votes', () => {
  it('changes and withdraws a vote instead of counting it twice', async () => {
    jest.useFakeTimers();
    try {
      const hazard: Hazard = {
        id: 'h',
        type: 'pothole',
        lat: 30,
        lng: 31,
        heading: 0,
        reportedBy: 'x',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        confirmations: 0,
        denials: 0,
        status: 'active',
      };
      const repo = new MockHazardRepository([hazard]);
      const settle = async <T,>(promise: Promise<T>) => {
        await jest.advanceTimersByTimeAsync(500);
        return promise;
      };
      expect(await settle(repo.vote('h', true))).toMatchObject({ confirmations: 1, denials: 0 });
      expect(await settle(repo.vote('h', false))).toMatchObject({ confirmations: 0, denials: 1 });
      expect(await settle(repo.withdrawVote('h'))).toMatchObject({ confirmations: 0, denials: 0, status: 'active' });
    } finally {
      jest.useRealTimers();
    }
  });
});

// ---------------------------------------------------------------------------
// Trips
// ---------------------------------------------------------------------------
const point = (ts: number, lat: number, speedKmh: number, limitKmh = 60): TripPoint => ({
  ts,
  lat,
  lng: 31,
  speedKmh,
  heading: 0,
  limitKmh,
});

describe('buildTripFromDrive', () => {
  it('needs at least two readings', () => {
    expect(buildTripFromDrive({ points: [point(0, 30, 10)], alerts: [], startedAt: 0, endedAt: 5000 })).toBeNull();
  });

  it('totals the drive the way the trip screens read it', () => {
    const trip = buildTripFromDrive({
      points: [point(1000, 30, 0), point(2000, 30.001, 70), point(3000, 30.002, 50, 0)],
      alerts: [{ ts: 1500, kind: 'camera', refId: 'eg-1', distanceM: 300 }],
      startedAt: 500,
      endedAt: 4000,
    });
    expect(trip).toMatchObject({
      startedAt: 500,
      endedAt: 4000,
      durationS: 4,
      distanceM: 222,
      maxSpeedKmh: 70,
      avgSpeedKmh: 40,
      // Only the 70 in a 60 counts; the reading with no known limit never does.
      overLimitCount: 1,
    });
    expect(trip?.points).toHaveLength(3);
    expect(trip?.alerts).toEqual([{ ts: 1500, kind: 'camera', refId: 'eg-1', distanceM: 300 }]);
  });
});

describe('drive store recording', () => {
  const alert = (refId: string): UpcomingAlert => ({ kind: 'camera', refId, title: 'Speed camera ahead', distanceM: 280.4 });

  it('records readings and new alerts only while driving', () => {
    const drive = createDriveStore();
    drive.getState().pushPoint(point(1, 30, 10));
    drive.getState().setActiveAlert(alert('preview'));
    expect(drive.getState()).toMatchObject({ tripPoints: [], tripAlerts: [] });

    drive.getState().startDrive(null);
    drive.getState().pushPoint(point(10, 30, 10));
    drive.getState().setActiveAlert(alert('eg-1'));
    drive.getState().setActiveAlert(alert('eg-1'));
    drive.getState().pushPoint(point(20, 30.001, 20));
    drive.getState().setActiveAlert(alert('eg-2'));
    expect(drive.getState().tripPoints.map((p) => p.ts)).toEqual([10, 20]);
    expect(drive.getState().tripAlerts).toEqual([
      { ts: 10, kind: 'camera', refId: 'eg-1', distanceM: 280 },
      { ts: 20, kind: 'camera', refId: 'eg-2', distanceM: 280 },
    ]);

    // Kept after stopping (for saving), cleared when the next drive starts.
    drive.getState().stopDrive();
    expect(drive.getState().tripPoints).toHaveLength(2);
    drive.getState().startDrive(null);
    expect(drive.getState()).toMatchObject({ tripPoints: [], tripAlerts: [] });
  });
});

const TRIP: Trip = buildTripFromDrive({
  points: [point(1000, 30, 0), point(2000, 30.001, 70)],
  alerts: [],
  startedAt: 1000,
  endedAt: 2000,
}) as Trip;

describe('SupabaseTripRepository', () => {
  it('saves the whole trip through save_trip and returns it with its new id', async () => {
    const fake = fakeSupabase({ signedInAs: 'user-1', rpc: () => ({ data: 'trip-uuid', error: null }) });
    const saved = await new SupabaseTripRepository(fake.client).save(TRIP);
    expect(fake.rpcCalls).toEqual([['save_trip', { trip: TRIP }]]);
    expect(saved).toEqual({ ...TRIP, id: 'trip-uuid' });
  });

  it('asks guests to sign in, and lists nothing for them', async () => {
    const repo = new SupabaseTripRepository(fakeSupabase({ signedInAs: null }).client);
    await expect(repo.save(TRIP)).rejects.toThrow(SIGN_IN_TO_SAVE_TRIPS);
    await expect(repo.list()).resolves.toEqual([]);
  });

  it('maps a save failure to a friendly message', async () => {
    const fake = fakeSupabase({
      signedInAs: 'user-1',
      rpc: () => ({ data: null, error: { code: '23514', message: 'trips_check violated' } }),
    });
    await expect(new SupabaseTripRepository(fake.client).save(TRIP)).rejects.toThrow(/not allowed/);
  });

  it('reads points and alerts back in seq order', () => {
    const row: TripRow = {
      id: 't',
      started_at: '2026-12-08T10:00:00Z',
      ended_at: '2026-12-08T10:01:00Z',
      distance_m: 100,
      duration_s: 60,
      max_speed_kmh: 50,
      avg_speed_kmh: 30,
      over_limit_count: 0,
      trip_points: [
        { seq: 1, recorded_at: '2026-12-08T10:01:00Z', lat: 30.1, lng: 31, speed_kmh: 50, heading: 0, limit_kmh: 60 },
        { seq: 0, recorded_at: '2026-12-08T10:00:00Z', lat: 30, lng: 31, speed_kmh: 10, heading: 0, limit_kmh: 60 },
      ],
      trip_alerts: [],
    };
    const trip = rowToTrip(row);
    expect(trip.points.map((p) => p.lat)).toEqual([30, 30.1]);
    expect(trip.startedAt).toBe(Date.parse('2026-12-08T10:00:00Z'));
  });
});

describe('trip store', () => {
  it('puts a recorded trip at the top of the list', async () => {
    const store = createTripStore({ trips: new MockTripRepository() });
    const saved = await store.getState().recordTrip(TRIP);
    expect(saved.id).toBe(`trip-${TRIP.startedAt}`);
    expect(store.getState().trips[0].id).toBe(saved.id);
  });
});

// ---------------------------------------------------------------------------
// Destinations and recents
// ---------------------------------------------------------------------------
const CITY_STARS: Destination = { id: 'dest-city-stars', name: 'City Stars', area: 'Nasr City', lat: 30.07, lng: 31.35 };
const TAHRIR: Destination = { id: 'dest-tahrir', name: 'Tahrir Square', area: 'Downtown', lat: 30.04, lng: 31.24 };

const bundledRoutes = (): RouteRepository => ({
  getDestinations: jest.fn(async () => [TAHRIR]),
  getRoute: jest.fn(async (destination: Destination) => ({ destinationId: destination.id, points: [], distanceM: 0, durationS: 0 })),
});

describe('SupabaseDestinationCatalog', () => {
  it('reads the public catalog in sort order', async () => {
    const fake = fakeSupabase({ signedInAs: null, respond: () => ({ data: [CITY_STARS], error: null }) });
    await expect(new SupabaseDestinationCatalog(fake.client, bundledRoutes()).getDestinations()).resolves.toEqual([CITY_STARS]);
    expect(fake.queries[0].ops).toContainEqual(['order', 'sort_order', { ascending: true }]);
  });

  it('falls back to the bundled list when offline, and leaves routing to OSRM', async () => {
    const fake = fakeSupabase({ respond: () => ({ data: null, error: { message: 'Network request failed' } }) });
    const routes = bundledRoutes();
    const catalog = new SupabaseDestinationCatalog(fake.client, routes);
    await expect(catalog.getDestinations()).resolves.toEqual([TAHRIR]);
    await catalog.getRoute(TAHRIR, { lat: 30, lng: 31 });
    expect(routes.getRoute).toHaveBeenCalledWith(TAHRIR, { lat: 30, lng: 31 });
  });
});

describe('SupabaseRecentDestinationRepository', () => {
  it('upserts a choice with a fresh used_at for the signed-in driver', async () => {
    const fake = fakeSupabase({ signedInAs: 'user-1' });
    const now = new Date('2026-12-08T12:00:00Z');
    await new SupabaseRecentDestinationRepository(fake.client, () => now).remember('user-1', CITY_STARS);
    expect(fake.queries[0].ops[0]).toEqual([
      'upsert',
      {
        user_id: 'user-1',
        destination_id: 'dest-city-stars',
        name: 'City Stars',
        area: 'Nasr City',
        lat: 30.07,
        lng: 31.35,
        used_at: '2026-12-08T12:00:00.000Z',
      },
      { onConflict: 'user_id,destination_id' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Account changes: hazards, trips and recents follow the signed-in driver.
// ---------------------------------------------------------------------------
function fakeAuth(): AuthRepository {
  return {
    signIn: jest.fn(async (email: string) => ({ id: email === 'b@x.com' ? 'user-b' : 'user-a', name: 'D', email })),
    signUp: jest.fn<AuthRepository['signUp']>(),
    checkUsername: jest.fn<AuthRepository['checkUsername']>(),
    signInWithProvider: jest.fn<AuthRepository['signInWithProvider']>(),
    updateProfile: jest.fn(async (user: User) => user),
    signOut: jest.fn(async () => undefined),
    restoreSession: jest.fn(async (saved: User | null) => saved),
    onSessionEnded: jest.fn(() => () => undefined),
  };
}

async function flush() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe('account data follows the signed-in driver', () => {
  function setup() {
    const session = createSessionStore({ auth: fakeAuth(), storage: memoryStorage() });
    const getActive = jest.fn(async () => [] as Hazard[]);
    const hazards = createHazardStore({
      hazards: { getActive, report: jest.fn<() => Promise<Hazard>>(), vote: jest.fn<() => Promise<Hazard>>(), withdrawVote: jest.fn<() => Promise<Hazard>>() },
    });
    const trips = createTripStore({ trips: new MockTripRepository() });
    const routes = createRouteStore({ routes: bundledRoutes(), storage: memoryStorage() });
    const recents = new MockRecentDestinationRepository();
    syncAccountData({ session, hazards, trips, routes }, recents);
    return { session, hazards, trips, routes, recents, getActive };
  }

  it('reloads hazards on sign-in and drops hazards, trips and recents on sign-out', async () => {
    const { session, hazards, trips, routes, getActive } = setup();
    await session.getState().signIn('a@x.com', 'pw');
    await flush();
    expect(getActive).toHaveBeenCalledTimes(1);

    hazards.setState({ hazards: [{ id: 'h' } as Hazard] });
    await trips.getState().recordTrip(TRIP);
    routes.setState({ recent: [TAHRIR] });
    await session.getState().signOut();
    expect(hazards.getState().hazards).toEqual([]);
    expect(trips.getState().trips).toEqual([]);
    expect(routes.getState().recent).toEqual([]);
  });

  it('loads the account recents on sign-in and remembers new choices', async () => {
    const { session, routes, recents } = setup();
    await recents.remember('user-a', CITY_STARS);
    await session.getState().signIn('a@x.com', 'pw');
    await flush();
    expect(routes.getState().recent).toEqual([CITY_STARS]);

    await routes.getState().selectDestination(TAHRIR, { lat: 30, lng: 31 });
    await flush();
    await expect(recents.list('user-a')).resolves.toEqual([TAHRIR, CITY_STARS]);
  });

  it('gives a new account this phone’s recents', async () => {
    const { session, routes, recents } = setup();
    routes.setState({ recent: [TAHRIR, CITY_STARS] });
    await session.getState().signIn('b@x.com', 'pw');
    await flush();
    await expect(recents.list('user-b')).resolves.toEqual([TAHRIR, CITY_STARS]);
  });
});
