import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Settings, User } from '../src/models/entities';
import type { AuthRepository, ProfileChanges, SettingsRepository } from '../src/models/repositories';
import { MockSettingsRepository } from './support/repositories';
import {
  avatarFileType,
  normalizePhone,
  PROVIDER_UNAVAILABLE,
  SupabaseAuthRepository,
  type ReadFileBytes,
} from '../src/models/repositories/supabase/SupabaseAuthRepository';
import { SupabaseSettingsRepository } from '../src/models/repositories/supabase/SupabaseSettingsRepository';
import { rowToSettings, settingsToRow } from '../src/models/repositories/supabase/settingsRow';
import { IDENTITY_LOCKED_MESSAGE, NETWORK_MESSAGE, userFacingError } from '../src/models/repositories/supabase/userFacingError';
import { syncSettingsWithAccount } from '../src/models/stores/settingsSync';
import { createSessionStore } from '../src/models/stores/useSessionStore';
import { createSettingsStore } from '../src/models/stores/useSettingsStore';
import { DEFAULT_SETTINGS } from '../src/models/utils/constants';
import { memoryStorage } from '../test-support/memoryStorage';

// ---------------------------------------------------------------------------
// A fake of the slice of supabase-js the repositories use. Every query is
// recorded; reads answer from `rows`, writes answer with `writeError`.
// ---------------------------------------------------------------------------
type Call = [string, ...unknown[]];

function fakeSupabase(options: {
  session?: { user: { id: string; email?: string; user_metadata?: Record<string, unknown> } } | null;
  rows?: Record<string, unknown>;
  writeError?: unknown;
  auth?: Record<string, unknown>;
}) {
  const calls: Call[] = [];
  const storageCalls: Call[] = [];
  let session = options.session ?? null;

  const from = (table: string) => {
    const builder = {
      select(columns: string) {
        calls.push(['select', table, columns]);
        return builder;
      },
      eq(column: string, value: unknown) {
        calls.push(['eq', table, column, value]);
        return builder;
      },
      update(values: unknown) {
        calls.push(['update', table, values]);
        return builder;
      },
      insert(values: unknown) {
        calls.push(['insert', table, values]);
        return builder;
      },
      async upsert(values: unknown, upsertOptions: unknown) {
        calls.push(['upsert', table, values, upsertOptions]);
        return { data: null, error: options.writeError ?? null };
      },
      async maybeSingle() {
        return { data: options.rows?.[table] ?? null, error: null };
      },
      then(resolve: (value: { data: null; error: unknown }) => void) {
        resolve({ data: null, error: options.writeError ?? null });
      },
    };
    return builder;
  };

  const auth = {
    getSession: jest.fn(async (_args?: unknown) => ({ data: { session }, error: null })),
    signInWithPassword: jest.fn(async (_args?: unknown) => ({ data: { user: session?.user ?? null, session }, error: null })),
    signUp: jest.fn(async (_args?: unknown) => ({ data: { user: session?.user ?? null, session }, error: null })),
    updateUser: jest.fn(async (_args?: unknown) => ({ data: {}, error: null })),
    signOut: jest.fn(async (_args?: unknown) => {
      session = null;
      return { error: null };
    }),
    onAuthStateChange: jest.fn((_listener?: unknown) => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    ...options.auth,
  };

  const storage = {
    from: (bucket: string) => ({
      upload: jest.fn(async (path: string, body: unknown, uploadOptions: unknown) => {
        storageCalls.push(['upload', bucket, path, body, uploadOptions]);
        return { data: { path }, error: null };
      }),
      remove: jest.fn(async (paths: string[]) => {
        storageCalls.push(['remove', bucket, paths]);
        return { data: [], error: null };
      }),
      createSignedUrl: jest.fn(async (path: string, ttl: number) => {
        storageCalls.push(['createSignedUrl', bucket, path, ttl]);
        return { data: { signedUrl: `https://signed.example/${path}` }, error: null };
      }),
    }),
  };

  const client = { from, auth, storage } as unknown as SupabaseClient;
  return { client, calls, storageCalls, auth };
}

const noBytes: ReadFileBytes = async () => new ArrayBuffer(0);

const AUTH_USER = { id: 'uid-1', email: 'driver@example.com', user_metadata: { name: 'Driver' } };
const PROFILE = { name: 'Nour Hassan', first_name: 'Nour', last_name: 'Hassan', username: 'driver', gender: 'female', phone: null, avatar_path: null };

describe('userFacingError', () => {
  it('maps Auth, Postgres, Storage and network failures to driver-facing messages', () => {
    expect(userFacingError({ name: 'AuthApiError', code: 'invalid_credentials', status: 400 }, 'x').message).toBe(
      'Incorrect email or password',
    );
    expect(userFacingError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }, 'x').message).toBe(
      NETWORK_MESSAGE,
    );
    expect(userFacingError(new TypeError('Network request failed'), 'x').message).toBe(NETWORK_MESSAGE);
    expect(userFacingError({ code: '23514', message: 'new row violates check constraint "x"' }, 'x').message).toMatch(
      /not allowed/,
    );
    expect(userFacingError({ name: 'StorageApiError', statusCode: '413' }, 'x').message).toMatch(/under 5 MB/);
  });

  it('never passes raw server text through', () => {
    const raw = { code: 'XX000', message: 'relation "public.secret" does not exist', details: 'internal' };
    expect(userFacingError(raw, 'Could not save — try again').message).toBe('Could not save — try again');
    expect(userFacingError('boom', 'Fallback').message).toBe('Fallback');
  });
});

describe('user_settings mapping', () => {
  it('round-trips the defaults', () => {
    expect(rowToSettings(settingsToRow(DEFAULT_SETTINGS))).toEqual(DEFAULT_SETTINGS);
  });

  it('only ever sends values the table constraints accept', () => {
    const bad = {
      ...DEFAULT_SETTINGS,
      alertDistanceM: 250,
      amberThresholdPct: 50,
      enabledTypes: [],
      speedAlarmKmh: 400,
      hiddenOnMap: ['camera', 'not-a-type', 'camera'],
    } as unknown as Settings;
    const row = settingsToRow(bad);
    expect(row.alert_distance_m).toBe(300);
    expect(row.amber_threshold_pct).toBe(90);
    expect(row.enabled_types).toEqual(DEFAULT_SETTINGS.enabledTypes);
    expect(row.speed_alarm_kmh).toBeNull();
    expect(row.units).toBe('kmh');
    expect(row.hidden_on_map).toEqual(['camera']);
  });

  it('reads unexpected server values as the defaults', () => {
    const settings = rowToSettings({ sound_mode: 'loud', map_type: 'hybrid', speed_alarm_kmh: 100, enabled_types: ['camera'] });
    expect(settings.soundMode).toBe('all');
    expect(settings.mapType).toBe('standard');
    expect(settings.speedAlarmKmh).toBe(100);
    expect(settings.enabledTypes).toEqual(['camera']);
  });
});

describe('SupabaseAuthRepository', () => {
  it('signs up with first/last name, username and gender as metadata and never writes the profile itself', async () => {
    const fake = fakeSupabase({ session: { user: AUTH_USER }, rows: { profiles: PROFILE } });
    const repo = new SupabaseAuthRepository(fake.client, noBytes);
    const user = await repo.signUp({
      firstName: '  Nour ',
      lastName: ' Hassan  Ali ',
      email: ' Driver@Example.com ',
      password: 'secret123',
      username: ' @Driver ',
      gender: 'female',
    });
    expect(fake.auth.signUp).toHaveBeenCalledWith({
      email: 'driver@example.com',
      password: 'secret123',
      options: { data: { first_name: 'Nour', last_name: 'Hassan  Ali', name: 'Nour Hassan Ali', username: 'driver', gender: 'female' } },
    });
    expect(user).toEqual({
      id: 'uid-1',
      name: 'Nour Hassan',
      firstName: 'Nour',
      lastName: 'Hassan',
      email: 'driver@example.com',
      username: 'driver',
      gender: 'female',
      phone: undefined,
      avatarUri: undefined,
    });
    expect(fake.calls.filter(([kind, table]) => table === 'profiles' && kind !== 'select' && kind !== 'eq')).toEqual([]);
  });

  it('reports a sign-up that returned no session as null, so the driver signs in', async () => {
    const fake = fakeSupabase({
      auth: { signUp: jest.fn(async () => ({ data: { user: AUTH_USER, session: null }, error: null })) },
    });
    await expect(new SupabaseAuthRepository(fake.client, noBytes).signUp({ firstName: 'D', lastName: 'River', email: 'd@x.com', password: 'pw', username: 'driver', gender: 'male' })).resolves.toBeNull();
  });

  it('turns a failed sign-in into a friendly message', async () => {
    const fake = fakeSupabase({
      auth: {
        signInWithPassword: jest.fn(async (_args?: unknown) => ({
          data: { user: null, session: null },
          error: { name: 'AuthApiError', code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' },
        })),
      },
    });
    await expect(new SupabaseAuthRepository(fake.client, noBytes).signIn('d@x.com', 'nope')).rejects.toThrow(
      'Incorrect email or password',
    );
  });

  it('refuses Google and Apple sign-in clearly instead of faking a user', async () => {
    const repo = new SupabaseAuthRepository(fakeSupabase({}).client, noBytes);
    await expect(repo.signInWithProvider()).rejects.toThrow(PROVIDER_UNAVAILABLE);
  });

  it('uploads a new photo as an ArrayBuffer with its content type into the user folder', async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const readBytes = jest.fn(async (_uri: string) => bytes);
    const fake = fakeSupabase({
      session: { user: AUTH_USER },
      rows: { profiles: { avatar_path: 'uid-1/avatar-1.jpg' } },
    });
    const repo = new SupabaseAuthRepository(fake.client, readBytes, () => 42);
    const saved: User = { id: 'uid-1', name: 'Driver', email: 'driver@example.com', avatarUri: 'https://signed.example/old' };

    const user = await repo.updateProfile(saved, {
      firstName: ' New ',
      lastName: 'Name ',
      email: 'driver@example.com',
      phone: '+20 100 123-4567',
      avatarUri: 'file:///cache/picked.PNG',
    });

    expect(readBytes).toHaveBeenCalledWith('file:///cache/picked.PNG');
    expect(fake.storageCalls).toContainEqual([
      'upload',
      'avatars',
      'uid-1/avatar-42.png',
      bytes,
      { contentType: 'image/png', upsert: false },
    ]);
    expect(fake.calls).toContainEqual([
      'update',
      'profiles',
      { first_name: 'New', last_name: 'Name', name: 'New Name', phone: '+201001234567', avatar_path: 'uid-1/avatar-42.png' },
    ]);
    expect(fake.calls.some(([kind]) => kind === 'insert')).toBe(false);
    // The replaced photo is removed; the new one comes back as a signed link.
    expect(fake.storageCalls).toContainEqual(['remove', 'avatars', ['uid-1/avatar-1.jpg']]);
    expect(user.avatarUri).toBe('https://signed.example/uid-1/avatar-42.png');
    expect(fake.auth.updateUser).not.toHaveBeenCalled();
  });

  it('never sends username or gender: they are permanent after sign-up', async () => {
    const fake = fakeSupabase({ session: { user: AUTH_USER }, rows: { profiles: { avatar_path: null } } });
    const repo = new SupabaseAuthRepository(fake.client, noBytes);
    const saved: User = { id: 'uid-1', name: 'Driver', email: 'driver@example.com', username: 'driver', gender: 'female' };
    const sneaky = { firstName: 'Driver', lastName: 'One', email: 'driver@example.com', username: 'someone.else', gender: 'male' } as unknown as ProfileChanges;
    const user = await repo.updateProfile(saved, sneaky);
    const update = fake.calls.find(([kind, table]) => kind === 'update' && table === 'profiles');
    expect(update?.[2]).toEqual({ first_name: 'Driver', last_name: 'One', name: 'Driver One', phone: null, avatar_path: null });
    expect(user).toMatchObject({ username: 'driver', gender: 'female' });
  });

  it('turns the database lock on username and gender into a friendly message', async () => {
    const lockError = { code: 'RS001', message: 'Your username cannot be changed after sign-up', details: null, hint: 'username is permanent' };
    expect(userFacingError(lockError, 'x').message).toBe(IDENTITY_LOCKED_MESSAGE);
    const fake = fakeSupabase({ session: { user: AUTH_USER }, rows: { profiles: { avatar_path: null } }, writeError: lockError });
    const repo = new SupabaseAuthRepository(fake.client, noBytes);
    const saved: User = { id: 'uid-1', name: 'Driver', email: 'driver@example.com' };
    await expect(repo.updateProfile(saved, { firstName: 'Driver', lastName: 'One', email: 'driver@example.com' })).rejects.toThrow(IDENTITY_LOCKED_MESSAGE);
  });

  it('requests an email change through Auth and keeps the old email until it is confirmed', async () => {
    const fake = fakeSupabase({ session: { user: AUTH_USER }, rows: { profiles: { avatar_path: null } } });
    const repo = new SupabaseAuthRepository(fake.client, noBytes);
    const saved: User = { id: 'uid-1', name: 'Driver', email: 'driver@example.com' };
    const user = await repo.updateProfile(saved, { firstName: 'Driver', lastName: 'One', email: 'new@example.com' });
    expect(fake.auth.updateUser).toHaveBeenCalledWith({ email: 'new@example.com' });
    expect(user.email).toBe('driver@example.com');
  });

  it('restores nobody when there is no saved session', async () => {
    const repo = new SupabaseAuthRepository(fakeSupabase({ session: null }).client, noBytes);
    await expect(repo.restoreSession({ id: 'old', name: 'Old', email: 'o@x.com' })).resolves.toBeNull();
  });

  it('keeps the remembered user when the profile cannot be read', async () => {
    const fake = fakeSupabase({ session: { user: AUTH_USER } });
    const repo = new SupabaseAuthRepository(fake.client, noBytes);
    const saved: User = { id: 'uid-1', name: 'Remembered', email: 'driver@example.com', phone: '+20123' };
    await expect(repo.restoreSession(saved)).resolves.toEqual(saved);
  });

  it('helpers match the database checks', () => {
    expect(normalizePhone(' +20 (100) 123-4567 ')).toBe('+201001234567');
    expect(normalizePhone('   ')).toBeNull();
    expect(avatarFileType('file:///x/photo.heic')).toEqual({ contentType: 'image/heic', ext: 'heic' });
    expect(avatarFileType('content://media/42')).toEqual({ contentType: 'image/jpeg', ext: 'jpg' });
  });
});

describe('SupabaseSettingsRepository', () => {
  it('saves every column for the signed-in user only, and maps write errors', async () => {
    const fake = fakeSupabase({});
    await new SupabaseSettingsRepository(fake.client).save('uid-1', DEFAULT_SETTINGS);
    expect(fake.calls[0]).toEqual([
      'upsert',
      'user_settings',
      { user_id: 'uid-1', ...settingsToRow(DEFAULT_SETTINGS) },
      { onConflict: 'user_id' },
    ]);

    const failing = fakeSupabase({ writeError: { code: '23514', message: 'violates check constraint' } });
    await expect(new SupabaseSettingsRepository(failing.client).save('uid-1', DEFAULT_SETTINGS)).rejects.toThrow(
      /not allowed/,
    );
  });
});

// ---------------------------------------------------------------------------
// Stores: session restore, ended sessions, and the account settings sync.
// ---------------------------------------------------------------------------
function fakeAuth(overrides: Partial<AuthRepository> = {}): AuthRepository & { endSession(): void } {
  let ended: (() => void) | null = null;
  return {
    signIn: jest.fn(async (email: string) => ({ id: email === 'b@x.com' ? 'user-b' : 'user-a', name: 'D', email })),
    signUp: jest.fn<AuthRepository['signUp']>(),
    checkUsername: jest.fn<AuthRepository['checkUsername']>(),
    signInWithProvider: jest.fn<AuthRepository['signInWithProvider']>(),
    updateProfile: jest.fn(async (user: User) => user),
    signOut: jest.fn(async () => undefined),
    restoreSession: jest.fn(async (saved: User | null) => saved),
    onSessionEnded: jest.fn((listener: () => void) => {
      ended = listener;
      return () => undefined;
    }),
    endSession: () => ended?.(),
    ...overrides,
  };
}

async function flush() {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe('session store with a real session behind it', () => {
  it('clears the remembered user when the saved session is gone', async () => {
    const storage = memoryStorage({
      'roadsense.session': JSON.stringify({ state: { user: { id: 'u', name: 'D', email: 'd@x.com' } }, version: 0 }),
    });
    const auth = fakeAuth({ restoreSession: jest.fn(async () => null) });
    const store = createSessionStore({ auth, storage });
    await store.persist.rehydrate();
    await flush();
    expect(store.getState().user).toBeNull();
    expect(store.getState().hasHydrated).toBe(true);
  });

  it('signs the driver out when the session ends elsewhere', async () => {
    const auth = fakeAuth();
    const store = createSessionStore({ auth, storage: memoryStorage() });
    await store.getState().signIn('a@x.com', 'pw');
    auth.endSession();
    expect(store.getState().user).toBeNull();
  });

  it('reports an email change that still needs confirming', async () => {
    const auth = fakeAuth();
    const store = createSessionStore({ auth, storage: memoryStorage() });
    await store.getState().signIn('a@x.com', 'pw');
    await expect(store.getState().updateProfile({ firstName: 'D', lastName: 'X', email: 'new@x.com' })).resolves.toEqual({
      emailChangePending: true,
    });
  });
});

describe('settings follow the signed-in account', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  function setup(repository: SettingsRepository = new MockSettingsRepository()) {
    const auth = fakeAuth();
    const session = createSessionStore({ auth, storage: memoryStorage() });
    const settings = createSettingsStore({ storage: memoryStorage() });
    syncSettingsWithAccount(session, settings, repository, 1000);
    return { session, settings, repository };
  }

  it('loads the account settings on sign-in and saves changes after a pause', async () => {
    const repository = new MockSettingsRepository();
    await repository.save('user-a', { ...DEFAULT_SETTINGS, soundMode: 'muted' });
    const save = jest.spyOn(repository, 'save');
    const { session, settings } = setup(repository);

    await session.getState().signIn('a@x.com', 'pw');
    await flush();
    expect(settings.getState().soundMode).toBe('muted');

    settings.getState().setMapType('satellite');
    settings.getState().setNorthUp(true);
    expect(save).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toBe('user-a');
    expect(save.mock.calls[0][1]).toMatchObject({ mapType: 'satellite', northUp: true, soundMode: 'muted' });
  });

  it('cancels a pending save on sign-out and does not carry settings to the next account', async () => {
    const repository = new MockSettingsRepository();
    const save = jest.spyOn(repository, 'save');
    const { session, settings } = setup(repository);

    await session.getState().signIn('a@x.com', 'pw');
    await flush();
    jest.runOnlyPendingTimers(); // the new account takes the device settings once
    save.mockClear();

    settings.getState().setSoundMode('vibrate');
    await session.getState().signOut();
    jest.advanceTimersByTime(5000);
    expect(save).not.toHaveBeenCalled();
    expect(settings.getState().soundMode).toBe(DEFAULT_SETTINGS.soundMode);

    await session.getState().signIn('b@x.com', 'pw');
    await flush();
    jest.runOnlyPendingTimers();
    expect(save).toHaveBeenCalledWith('user-b', expect.objectContaining({ soundMode: DEFAULT_SETTINGS.soundMode }));
  });

  it('keeps at least one alert type on', () => {
    const settings = createSettingsStore({ storage: memoryStorage() });
    settings.getState().update({ enabledTypes: ['camera'] });
    settings.getState().toggleType('camera');
    expect(settings.getState().enabledTypes).toEqual(['camera']);
    settings.getState().update({ enabledTypes: [], soundMode: 'muted' });
    expect(settings.getState()).toMatchObject({ enabledTypes: ['camera'], soundMode: 'muted' });
  });
});
