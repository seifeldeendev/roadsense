import type { Dependencies } from '../../src/models/di/dependencies';
import { OsrmRouteRepository } from '../../src/models/repositories/osrm/OsrmRouteRepository';
import { fakeLocation } from './fakeLocation';
import { MockAuthRepository } from './MockAuthRepository';
import {
  MockHazardRepository,
  MockRecentDestinationRepository,
  MockSettingsRepository,
  MockTripRepository,
} from './repositories';
import { MockRouteRepository } from './routes';

// The in-memory account data and phone position Jest runs the app on (the app
// itself has none):
// test-support/jestSetup.js makes these createDependencies' defaults, and a
// test's own overrides still win.
export function inMemoryRepositories(): Partial<Dependencies> {
  return {
    auth: new MockAuthRepository(),
    hazards: new MockHazardRepository(),
    trips: new MockTripRepository(),
    settings: new MockSettingsRepository(),
    routes: new OsrmRouteRepository(new MockRouteRepository()),
    recents: new MockRecentDestinationRepository(),
    location: fakeLocation(),
  };
}
