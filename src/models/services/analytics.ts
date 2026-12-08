import type { Analytics, AnalyticsEvent, AnalyticsParams, KeyValueStorage } from '../repositories';
import { deviceStorage } from './keyValueStorage';

// Google Analytics 4 Measurement Protocol: plain HTTPS, no SDK, no billing, and
// it works in Expo Go. https://developers.google.com/analytics/devguides/collection/protocol/ga4
export const GA_COLLECT_URL = 'https://www.google-analytics.com/mp/collect';
export const CLIENT_ID_KEY = 'roadsense.analytics.clientId';
// GA4 shows an event in Realtime only with a session and some engagement time.
const ENGAGEMENT_TIME_MS = 100;

type Fetch = (url: string, init: { method: 'POST'; body: string; headers: Record<string, string> }) => Promise<unknown>;

export type AnalyticsConfig = {
  measurementId: string | undefined;
  apiSecret: string | undefined;
  storage: KeyValueStorage;
  fetch: Fetch;
  // ms since epoch, for the session id and a new client id.
  now?: () => number;
  random?: () => number;
};

// The GA client id format: "<random>.<seconds>". Anonymous, made once per install.
function newClientId(now: number, random: () => number): string {
  return `${Math.floor(random() * 2_147_483_647)}.${Math.floor(now / 1000)}`;
}

// An Analytics that posts each event to GA4. Without a measurement id and API
// secret it does nothing. Failures (offline, blocked) are swallowed: analytics
// must never break or slow a driver's action.
export function createAnalytics(config: AnalyticsConfig): Analytics {
  const { measurementId, apiSecret, storage } = config;
  if (!measurementId || !apiSecret) return { track: () => undefined };
  const now = config.now ?? Date.now;
  const random = config.random ?? Math.random;
  const sessionId = Math.floor(now() / 1000);
  const url = `${GA_COLLECT_URL}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;

  let clientId: Promise<string> | null = null;
  const getClientId = () => {
    clientId ??= storage
      .getItem(CLIENT_ID_KEY)
      .catch(() => null)
      .then(async (saved) => {
        if (saved !== null && saved.length > 0) return saved;
        const created = newClientId(now(), random);
        await storage.setItem(CLIENT_ID_KEY, created).catch(() => undefined);
        return created;
      });
    return clientId;
  };

  const send = async (event: AnalyticsEvent, params: AnalyticsParams) => {
    const body = {
      client_id: await getClientId(),
      events: [
        {
          name: event,
          params: { ...params, session_id: sessionId, engagement_time_msec: ENGAGEMENT_TIME_MS },
        },
      ],
    };
    await config.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  };

  return {
    track: (event, params = {}) => {
      send(event, params).catch(() => undefined);
    },
  };
}

// The app's analytics, from EXPO_PUBLIC_GA_MEASUREMENT_ID and
// EXPO_PUBLIC_GA_API_SECRET (read as literal properties so Expo inlines them).
// Off under Jest, so tests never post events.
export const appAnalytics: Analytics =
  process.env.JEST_WORKER_ID !== undefined
    ? { track: () => undefined }
    : createAnalytics({
        measurementId: process.env.EXPO_PUBLIC_GA_MEASUREMENT_ID,
        apiSecret: process.env.EXPO_PUBLIC_GA_API_SECRET,
        storage: deviceStorage,
        fetch: (url, init) => fetch(url, init),
      });
