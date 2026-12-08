import { describe, expect, it, jest } from '@jest/globals';
import type { HazardRepository } from '../src/models/repositories';
import { CLIENT_ID_KEY, createAnalytics, GA_COLLECT_URL, appAnalytics } from '../src/models/services/analytics';
import { createHazardStore } from '../src/models/stores/useHazardStore';
import { memoryStorage } from '../test-support/memoryStorage';

jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

async function flush() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

type Call = [string, { method: string; body: string; headers: Record<string, string> }];

function setup(fetchImpl?: () => Promise<unknown>) {
  const calls: Call[] = [];
  const fetch = jest.fn(async (url: string, init: Call[1]) => {
    calls.push([url, init]);
    return fetchImpl ? fetchImpl() : { ok: true };
  });
  const storage = memoryStorage();
  const analytics = createAnalytics({
    measurementId: 'G-TEST123',
    apiSecret: 's3cret',
    storage,
    fetch,
    now: () => 1_765_000_000_000,
    random: () => 0.5,
  });
  return { analytics, calls, fetch, storage };
}

describe('GA4 Measurement Protocol analytics', () => {
  it('posts the event with a persisted anonymous client id, a session and engagement time', async () => {
    const { analytics, calls, storage } = setup();
    analytics.track('hazard_report', { hazard_type: 'pothole' });
    await flush();

    expect(calls).toHaveLength(1);
    const [url, init] = calls[0];
    expect(url).toBe(`${GA_COLLECT_URL}?measurement_id=G-TEST123&api_secret=s3cret`);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({
      client_id: '1073741823.1765000000',
      events: [
        {
          name: 'hazard_report',
          params: { hazard_type: 'pothole', session_id: 1765000000, engagement_time_msec: 100 },
        },
      ],
    });
    expect(storage.saved.get(CLIENT_ID_KEY)).toBe('1073741823.1765000000');
  });

  it('reuses the saved client id across launches', async () => {
    const { analytics, calls, storage } = setup();
    await storage.setItem(CLIENT_ID_KEY, '42.1700000000');
    analytics.track('login', { method: 'email' });
    analytics.track('drive_start');
    await flush();
    expect(calls.map(([, init]) => JSON.parse(init.body).client_id)).toEqual(['42.1700000000', '42.1700000000']);
  });

  it('fails silently when offline, without blocking or throwing', async () => {
    const { analytics, fetch } = setup(() => Promise.reject(new TypeError('Network request failed')));
    expect(() => analytics.track('drive_stop', { duration_s: 60 })).not.toThrow();
    await flush();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a measurement id or API secret', async () => {
    const fetch = jest.fn(async () => ({ ok: true }));
    const analytics = createAnalytics({ measurementId: '', apiSecret: undefined, storage: memoryStorage(), fetch });
    analytics.track('sign_up');
    await flush();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is off under Jest', () => {
    const original = globalThis.fetch;
    const spy = jest.fn();
    globalThis.fetch = spy as unknown as typeof fetch;
    try {
      appAnalytics.track('login');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = original;
    }
  });

  it('is reported from the stores after the action succeeds', async () => {
    const track = jest.fn();
    const hazard = {
      id: 'h1', type: 'pothole' as const, lat: 30, lng: 31, heading: 0, reportedBy: 'u', createdAt: '', expiresAt: '',
      confirmations: 0, denials: 0, status: 'active' as const,
    };
    const hazards: HazardRepository = {
      getActive: async () => [],
      report: async () => hazard,
      vote: async () => ({ ...hazard, confirmations: 1 }),
      withdrawVote: async () => hazard,
    };
    const store = createHazardStore({ hazards, analytics: { track } });
    await store.getState().report('pothole', 30, 31, 0);
    await store.getState().vote('h1', true);
    expect(track.mock.calls).toEqual([
      ['hazard_report', { hazard_type: 'pothole' }],
      ['hazard_vote', { still_there: true, hazard_type: 'pothole' }],
    ]);
  });
});
