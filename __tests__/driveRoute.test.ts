import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { useNavigationStore } from '@/models/di/production';

jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const nav = () => useNavigationStore.getState();

beforeEach(() => {
  nav().reset();
});

// A test that fails on fake timers must not leave them to the tests after it.
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

test('the drive map shows the planned route, and nothing once it is cleared or reset', () => {
  const listener = jest.fn();
  const unsubscribe = useNavigationStore.subscribe((state, previous) => {
    if (state.driveRoute !== previous.driveRoute) listener();
  });
  expect(nav().driveRoute).toEqual([]);

  const planned = [
    { lat: 30.2, lng: 31.5 },
    { lat: 30.21, lng: 31.5 },
  ];
  nav().showPlannedRoute(planned);
  expect(nav().driveRoute).toBe(planned);
  expect(listener).toHaveBeenCalledTimes(1);

  nav().showPlannedRoute(null);
  expect(nav().driveRoute).toEqual([]);
  nav().showPlannedRoute(planned);
  nav().reset();
  expect(nav().driveRoute).toEqual([]);
  unsubscribe();
});

test('routes from the fallback are marked as estimates when road routing is unreachable', async () => {
  const { OsrmRouteRepository } = require('@/models/repositories/osrm/OsrmRouteRepository');
  const { MockRouteRepository } = require('./support/routes');
  const original = globalThis.fetch;
  globalThis.fetch = jest.fn(() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
  try {
    const repo = new OsrmRouteRepository(new MockRouteRepository());
    const route = await repo.getRoute(
      { id: 'dest-x', name: 'X', area: '', lat: 30.3, lng: 31.6 },
      { lat: 30.2, lng: 31.5 },
    );
    expect(route.estimated).toBe(true);
    expect(route.points.length).toBeGreaterThan(2);
  } finally {
    globalThis.fetch = original;
  }
});
