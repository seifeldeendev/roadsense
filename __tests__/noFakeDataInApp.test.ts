import { describe, expect, it } from '@jest/globals';
import { OfflineRouteRepository, BUNDLED_DESTINATIONS } from '../src/models/repositories/routes/OfflineRouteRepository';
import { CONFIGURATION_ERROR, unconfiguredBackend } from '../src/models/repositories/supabase/unconfigured';

const { sourceFiles, readSource } = require('../test-support/sourceFiles') as {
  sourceFiles: (dir: string) => string[];
  readSource: (file: string) => string;
};

describe('the app ships no fake data', () => {
  it('has no mock repositories, mock fixtures, demo account or Demo Drive in src/', () => {
    const offenders = sourceFiles('src').filter((file) => {
      const text = readSource(file);
      return /\bMock[A-Z]\w*|\bMOCK_[A-Z]|repositories\/mock|demo@roadsense|Drive2026|[Dd]emo ?[Dd]rive|DEMO_ROUTE|takeDemoPlayback|locationSource\b/.test(text);
    });
    expect(offenders).toEqual([]);
  });

  it('reports a missing Supabase configuration instead of faking an account', async () => {
    const backend = unconfiguredBackend();
    await expect(backend.auth.signIn('a@b.com', 'secret123')).rejects.toThrow(CONFIGURATION_ERROR);
    await expect(backend.auth.signUp({ firstName: 'A', lastName: 'B', email: 'a@b.com', password: 'secret123', username: 'aaa', gender: 'male' })).rejects.toThrow(CONFIGURATION_ERROR);
    await expect(backend.trips.list()).rejects.toThrow(CONFIGURATION_ERROR);
    await expect(backend.hazards.getActive()).rejects.toThrow(CONFIGURATION_ERROR);
    // Launch still works: there is simply nobody signed in.
    await expect(backend.auth.restoreSession(null)).resolves.toBeNull();
  });

  it('keeps the real offline catalog and an estimated route when routing is unreachable', async () => {
    const routes = new OfflineRouteRepository();
    await expect(routes.getDestinations()).resolves.toEqual(BUNDLED_DESTINATIONS);
    const route = await routes.getRoute(BUNDLED_DESTINATIONS[0], { lat: 30.05, lng: 31.3 });
    expect(route).toMatchObject({ destinationId: BUNDLED_DESTINATIONS[0].id, estimated: true });
  });
});
