import { describe, expect, it, jest } from '@jest/globals';
import type { Destination, LatLng, PlannedRoute } from '../src/models/entities';
import type { Geocoder, RouteRepository } from '../src/models/repositories';
import { decodePolyline } from '../src/models/logic/routes/decodePolyline';
import { fullName, splitName } from '../src/models/logic/auth/names';
import {
  GooglePlacesGeocoder,
  PLACES_FIELD_MASK,
  PLACES_SEARCH_URL,
  placesLanguage,
} from '../src/models/repositories/google/GooglePlacesGeocoder';
import {
  GoogleRoutesRepository,
  parseDurationS,
  ROUTES_FIELD_MASK,
  ROUTES_URL,
} from '../src/models/repositories/google/GoogleRoutesRepository';
import type { FetchJson } from '../src/models/repositories/google/googleFetch';
import { PLACE_SEARCH_OFFLINE } from '../src/models/repositories/geocoding/PhotonGeocoder';
import { googleMapsApiKey } from '../src/models/services/googleMapsKey';

type Sent = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

function fakeFetch(answer: { ok?: boolean; status?: number; body?: unknown } | 'offline') {
  const sent: Sent[] = [];
  const fetchJson: FetchJson = jest.fn(async (url: string, init: Parameters<FetchJson>[1]) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) as Record<string, unknown> });
    if (answer === 'offline') throw new TypeError('Network request failed');
    return { ok: answer.ok ?? true, status: answer.status ?? 200, json: async () => answer.body };
  });
  return { fetchJson, sent };
}

const HERE: LatLng = { lat: 30.0444, lng: 31.2357 };
const CFC: Destination = { id: 'cfc', name: 'Cairo Festival City', area: 'New Cairo', lat: 30.0291, lng: 31.4073 };

describe('decodePolyline', () => {
  it("decodes Google's documented example", () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
  });

  it('stops cleanly on an empty or cut-off string', () => {
    expect(decodePolyline('')).toEqual([]);
    expect(decodePolyline('_p~iF~ps|U_ul')).toEqual([{ lat: 38.5, lng: -120.2 }]);
  });
});

describe('Google Places (New) place search', () => {
  const fallback = (): Geocoder & { search: jest.Mock } =>
    ({
      search: jest.fn(async () => [{ id: 'osm-1', name: 'OSM place', area: '', lat: 30, lng: 31 }]),
      describe: jest.fn(async () => ({ name: 'Phone label', area: '' })),
    }) as unknown as Geocoder & { search: jest.Mock };

  it('asks Text Search with the key, a field mask, Egypt and a bias around the driver', async () => {
    const { fetchJson, sent } = fakeFetch({
      body: {
        places: [
          {
            id: 'ChIJ1',
            displayName: { text: 'Cairo Festival City' },
            shortFormattedAddress: 'Cairo Festival City, New Cairo 1, Cairo Governorate, Egypt',
            location: { latitude: 30.0291, longitude: 31.4073 },
          },
          // Outside Egypt: dropped.
          { id: 'ChIJ2', displayName: { text: 'Festival City Dubai' }, location: { latitude: 25.22, longitude: 55.35 } },
          // No position: dropped.
          { id: 'ChIJ3', displayName: { text: 'Nowhere' } },
        ],
      },
    });
    const geocoder = new GooglePlacesGeocoder(fetchJson, 'test-key', fallback());
    await expect(geocoder.search(' festival city ', HERE)).resolves.toEqual([
      { id: 'gplace-ChIJ1', name: 'Cairo Festival City', area: 'New Cairo 1, Cairo Governorate', lat: 30.0291, lng: 31.4073 },
    ]);
    expect(sent[0].url).toBe(PLACES_SEARCH_URL);
    expect(sent[0].headers).toMatchObject({ 'X-Goog-Api-Key': 'test-key', 'X-Goog-FieldMask': PLACES_FIELD_MASK });
    expect(sent[0].body).toEqual({
      textQuery: 'festival city',
      languageCode: 'en',
      regionCode: 'EG',
      pageSize: 8,
      locationBias: { circle: { center: { latitude: 30.0444, longitude: 31.2357 }, radius: 50000 } },
    });
  });

  it('searches Arabic in Arabic, and biases to all of Egypt without a fix', async () => {
    expect(placesLanguage('مدينة نصر')).toBe('ar');
    const { fetchJson, sent } = fakeFetch({ body: { places: [] } });
    await new GooglePlacesGeocoder(fetchJson, 'k', fallback()).search('مدينة نصر');
    expect(sent[0].body).toMatchObject({ languageCode: 'ar', locationBias: { rectangle: expect.any(Object) } });
  });

  it('falls back to OpenStreetMap when Google refuses the request', async () => {
    const osm = fallback();
    const { fetchJson } = fakeFetch({ ok: false, status: 403 });
    await expect(new GooglePlacesGeocoder(fetchJson, 'k', osm).search('maadi', HERE)).resolves.toEqual([
      { id: 'osm-1', name: 'OSM place', area: '', lat: 30, lng: 31 },
    ]);
    expect(osm.search).toHaveBeenCalledWith('maadi', HERE);
  });

  it('shows one friendly message when offline', async () => {
    const osm = fallback();
    osm.search.mockImplementation(async () => {
      throw new Error('offline too');
    });
    const { fetchJson } = fakeFetch('offline');
    await expect(new GooglePlacesGeocoder(fetchJson, 'k', osm).search('maadi')).rejects.toThrow(PLACE_SEARCH_OFFLINE);
  });
});

describe('Google Routes API', () => {
  const ESTIMATE: PlannedRoute = { destinationId: 'cfc', points: [HERE, CFC], distanceM: 20000, durationS: 1500, estimated: true };
  const fallback = (): RouteRepository & { getRoute: jest.Mock } =>
    ({ getDestinations: jest.fn(async () => [CFC]), getRoute: jest.fn(async () => ESTIMATE) }) as unknown as RouteRepository & {
      getRoute: jest.Mock;
    };

  it('plans a driving route with traffic-aware ETA and decodes its polyline', async () => {
    const { fetchJson, sent } = fakeFetch({
      body: { routes: [{ distanceMeters: 21456, duration: '1534s', polyline: { encodedPolyline: '_p~iF~ps|U_ulLnnqC' } }] },
    });
    const route = await new GoogleRoutesRepository(fetchJson, 'k', fallback()).getRoute(CFC, HERE);
    expect(route).toEqual({
      destinationId: 'cfc',
      points: [
        { lat: 38.5, lng: -120.2 },
        { lat: 40.7, lng: -120.95 },
      ],
      distanceM: 21456,
      durationS: 1534,
    });
    expect(sent[0].url).toBe(ROUTES_URL);
    expect(sent[0].headers).toMatchObject({ 'X-Goog-Api-Key': 'k', 'X-Goog-FieldMask': ROUTES_FIELD_MASK });
    expect(sent[0].body).toMatchObject({
      origin: { location: { latLng: { latitude: 30.0444, longitude: 31.2357 } } },
      destination: { location: { latLng: { latitude: 30.0291, longitude: 31.4073 } } },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      units: 'METRIC',
    });
  });

  it('falls back (OSRM, then the offline estimate) when offline, refused or routeless', async () => {
    for (const answer of ['offline', { ok: false, status: 403 }, { body: { routes: [] } }] as const) {
      const backup = fallback();
      const { fetchJson } = fakeFetch(answer);
      await expect(new GoogleRoutesRepository(fetchJson, 'k', backup).getRoute(CFC, HERE)).resolves.toBe(ESTIMATE);
      expect(backup.getRoute).toHaveBeenCalledWith(CFC, HERE);
    }
  });

  it('reads "123s" durations', () => {
    expect(parseDurationS('165s')).toBe(165);
    expect(parseDurationS('12.6s')).toBe(13);
    expect(parseDurationS('soon')).toBeNull();
  });
});

describe('names', () => {
  it('joins and splits first and last names', () => {
    expect(fullName('  Nour ', ' Hassan  Ali ')).toBe('Nour Hassan Ali');
    expect(splitName('Seif El-Deen Elattar')).toEqual({ firstName: 'Seif', lastName: 'El-Deen Elattar' });
    expect(splitName('Cher')).toEqual({ firstName: 'Cher', lastName: '' });
  });
});

it('never calls Google from tests', () => {
  expect(googleMapsApiKey).toBe('');
});
