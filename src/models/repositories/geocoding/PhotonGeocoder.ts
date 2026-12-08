import type { Destination, LatLng } from '../../entities';
import type { Geocoder, PlaceLabel } from '../geocoder';

// Photon: OpenStreetMap place search by Komoot. Free, no key, no billing.
// https://photon.komoot.io — for light use; the app debounces every query.
export const PHOTON_URL = 'https://photon.komoot.io';
const TIMEOUT_MS = 6000;
const MAX_RESULTS = 8;
// Egypt's box (west, south, east, north): results stay inside the country.
export const EGYPT_BBOX = '24.7,22.0,36.9,31.7';

export const PLACE_SEARCH_OFFLINE = "Couldn't search places — check your connection and try again";

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    locality?: string;
    city?: string;
    county?: string;
    state?: string;
    countrycode?: string;
  };
};

type Fetch = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{
  ok: boolean;
  json(): Promise<unknown>;
}>;

// Arabic text is searched against the local (Arabic) names; anything else gets
// English names where OpenStreetMap has them.
export function photonLanguage(query: string): 'default' | 'en' {
  return /[\u0600-\u06FF]/.test(query) ? 'default' : 'en';
}

// One Photon result as a destination, or null when it is outside Egypt or has
// no usable name or position.
export function photonFeatureToDestination(feature: PhotonFeature): Destination | null {
  const [lng, lat] = feature.geometry?.coordinates ?? [];
  const p = feature.properties ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (p.countrycode !== undefined && p.countrycode.toUpperCase() !== 'EG') return null;
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  const name = p.name ?? (street.length > 0 ? street : undefined);
  if (name === undefined) return null;
  const area = [p.district ?? p.locality, p.city ?? p.county, p.state]
    .filter((part): part is string => typeof part === 'string' && part.length > 0 && part !== name)
    .filter((part, index, all) => all.indexOf(part) === index)
    .join(', ');
  return {
    id: `osm-${p.osm_type ?? 'X'}${p.osm_id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
    name,
    area,
    lat,
    lng,
  };
}

// Place search and labels from OpenStreetMap (Photon), biased to where the
// driver is and limited to Egypt. Labels fall back to the phone's geocoder.
export class PhotonGeocoder implements Geocoder {
  constructor(
    private readonly fetchJson: Fetch,
    private readonly fallbackDescribe: (position: LatLng) => Promise<PlaceLabel | null>,
  ) {}

  async search(query: string, near?: LatLng): Promise<Destination[]> {
    const q = query.trim();
    if (q.length === 0) return [];
    const params = new URLSearchParams({
      q,
      limit: String(MAX_RESULTS),
      lang: photonLanguage(q),
      bbox: EGYPT_BBOX,
    });
    if (near !== undefined) {
      params.set('lat', near.lat.toFixed(5));
      params.set('lon', near.lng.toFixed(5));
    }
    const body = await this.get(`${PHOTON_URL}/api/?${params.toString()}`);
    const seen = new Set<string>();
    const places: Destination[] = [];
    for (const feature of featuresOf(body)) {
      const place = photonFeatureToDestination(feature);
      if (place === null || seen.has(place.id)) continue;
      seen.add(place.id);
      places.push(place);
    }
    return places;
  }

  async describe(position: LatLng): Promise<PlaceLabel | null> {
    try {
      const body = await this.get(`${PHOTON_URL}/reverse?lat=${position.lat.toFixed(5)}&lon=${position.lng.toFixed(5)}`);
      const place = featuresOf(body).map(photonFeatureToDestination).find((found) => found !== null);
      if (place) return { name: place.name, area: place.area };
    } catch {
      // Offline or refused: the phone's own geocoder may still know.
    }
    return this.fallbackDescribe(position);
  }

  private async get(url: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await this.fetchJson(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(PLACE_SEARCH_OFFLINE);
      return await response.json();
    } catch {
      throw new Error(PLACE_SEARCH_OFFLINE);
    } finally {
      clearTimeout(timer);
    }
  }
}

function featuresOf(body: unknown): PhotonFeature[] {
  const features = (body as { features?: unknown } | null)?.features;
  return Array.isArray(features) ? (features as PhotonFeature[]) : [];
}
