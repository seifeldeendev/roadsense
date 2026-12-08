import { describe, expect, it, jest } from '@jest/globals';
import {
  EGYPT_BBOX,
  PHOTON_URL,
  PLACE_SEARCH_OFFLINE,
  PhotonGeocoder,
  photonFeatureToDestination,
  photonLanguage,
} from '../src/models/repositories/geocoding/PhotonGeocoder';
import { googleMapsDirectionsUrl } from '../src/models/logic/routes/googleMapsLink';

const CFC = {
  geometry: { coordinates: [31.4073, 30.0291] as [number, number] },
  properties: { osm_id: 42, osm_type: 'W', name: 'Cairo Festival City', district: 'New Cairo', city: 'Cairo', state: 'Cairo Governorate', countrycode: 'EG' },
};

function geocoderAnswering(body: unknown, ok = true) {
  const urls: string[] = [];
  const fetchJson = jest.fn(async (url: string) => {
    urls.push(url);
    return { ok, json: async () => body };
  });
  const fallback = jest.fn(async () => ({ name: 'Phone label', area: '' }));
  return { geocoder: new PhotonGeocoder(fetchJson, fallback), urls, fallback };
}

describe('Photon place search', () => {
  it('searches Egypt near the driver, English for Latin text', async () => {
    const { geocoder, urls } = geocoderAnswering({ features: [CFC, CFC] });
    const found = await geocoder.search(' festival city ', { lat: 30.05, lng: 31.24 });
    expect(found).toEqual([
      { id: 'osm-W42', name: 'Cairo Festival City', area: 'New Cairo, Cairo, Cairo Governorate', lat: 30.0291, lng: 31.4073 },
    ]);
    const url = new URL(urls[0]);
    expect(`${url.origin}${url.pathname}`).toBe(`${PHOTON_URL}/api/`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'festival city', limit: '8', lang: 'en', bbox: EGYPT_BBOX, lat: '30.05000', lon: '31.24000',
    });
  });

  it('searches Arabic text against the local names', () => {
    expect(photonLanguage('مدينة نصر')).toBe('default');
    expect(photonLanguage('Nasr City')).toBe('en');
  });

  it('drops places outside Egypt or without a name or position', () => {
    expect(photonFeatureToDestination({ ...CFC, properties: { ...CFC.properties, countrycode: 'SA' } })).toBeNull();
    expect(photonFeatureToDestination({ geometry: CFC.geometry, properties: { countrycode: 'EG' } })).toBeNull();
    expect(photonFeatureToDestination({ properties: CFC.properties })).toBeNull();
    expect(
      photonFeatureToDestination({ geometry: CFC.geometry, properties: { street: 'شارع التسعين', housenumber: '5', countrycode: 'EG' } })?.name,
    ).toBe('شارع التسعين 5');
  });

  it('rejects with a friendly message when offline or refused', async () => {
    const offline = new PhotonGeocoder(async () => {
      throw new TypeError('Network request failed');
    }, async () => null);
    await expect(offline.search('maadi')).rejects.toThrow(PLACE_SEARCH_OFFLINE);
    const { geocoder } = geocoderAnswering({}, false);
    await expect(geocoder.search('maadi')).rejects.toThrow(PLACE_SEARCH_OFFLINE);
  });

  it('labels a dropped pin from OSM, falling back to the phone when offline', async () => {
    const { geocoder } = geocoderAnswering({ features: [CFC] });
    await expect(geocoder.describe({ lat: 30.03, lng: 31.41 })).resolves.toEqual({
      name: 'Cairo Festival City', area: 'New Cairo, Cairo, Cairo Governorate',
    });
    const { geocoder: refused, fallback } = geocoderAnswering({}, false);
    await expect(refused.describe({ lat: 30, lng: 31 })).resolves.toEqual({ name: 'Phone label', area: '' });
    expect(fallback).toHaveBeenCalled();
  });
});

describe('Open in Google Maps', () => {
  it('builds a driving-directions link, with the origin when known', () => {
    expect(googleMapsDirectionsUrl({ lat: 30.0291, lng: 31.4073 }, { lat: 30.0444, lng: 31.2357 })).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=30.044400,31.235700&destination=30.029100,31.407300&travelmode=driving',
    );
    expect(googleMapsDirectionsUrl({ lat: 30.0291, lng: 31.4073 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=30.029100,31.407300&travelmode=driving',
    );
  });
});
