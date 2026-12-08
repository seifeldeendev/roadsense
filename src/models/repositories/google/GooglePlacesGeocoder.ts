import type { Destination, LatLng } from '../../entities';
import type { Geocoder, PlaceLabel } from '../geocoder';
import { PLACE_SEARCH_OFFLINE } from '../geocoding/PhotonGeocoder';
import { postGoogle, type FetchJson } from './googleFetch';

// Places API (New) Text Search: https://developers.google.com/maps/documentation/places/web-service/text-search
export const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
export const PLACES_FIELD_MASK = 'places.id,places.displayName,places.shortFormattedAddress,places.formattedAddress,places.location';
const MAX_RESULTS = 8;
// The widest bias circle the API accepts.
const BIAS_RADIUS_M = 50000;
// Egypt's box: results elsewhere are dropped.
const EGYPT = { south: 22.0, west: 24.7, north: 31.7, east: 36.9 };

type PlacesResponse = {
  places?: {
    id?: string;
    displayName?: { text?: string };
    shortFormattedAddress?: string;
    formattedAddress?: string;
    location?: { latitude?: number; longitude?: number };
  }[];
};

// Arabic text gets Arabic names and addresses, anything else English.
export function placesLanguage(query: string): 'ar' | 'en' {
  return /[\u0600-\u06FF]/.test(query) ? 'ar' : 'en';
}

export function placesRequestBody(query: string, near?: LatLng) {
  return {
    textQuery: query,
    languageCode: placesLanguage(query),
    regionCode: 'EG',
    pageSize: MAX_RESULTS,
    locationBias:
      near !== undefined
        ? { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: BIAS_RADIUS_M } }
        : {
            rectangle: {
              low: { latitude: EGYPT.south, longitude: EGYPT.west },
              high: { latitude: EGYPT.north, longitude: EGYPT.east },
            },
          },
  };
}

function inEgypt(lat: number, lng: number): boolean {
  return lat >= EGYPT.south && lat <= EGYPT.north && lng >= EGYPT.west && lng <= EGYPT.east;
}

// The area line: the address without the place's own name in front.
function areaOf(name: string, address: string | undefined): string {
  if (address === undefined) return '';
  const trimmed = address.startsWith(name) ? address.slice(name.length).replace(/^[\s,،-]+/, '') : address;
  return trimmed.replace(/[,،]\s*(Egypt|مصر)\s*$/u, '');
}

export function placesToDestinations(body: unknown): Destination[] {
  const places = (body as PlacesResponse | null)?.places;
  if (!Array.isArray(places)) return [];
  const found: Destination[] = [];
  for (const place of places) {
    const lat = place.location?.latitude;
    const lng = place.location?.longitude;
    const name = place.displayName?.text;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !name || !inEgypt(lat, lng)) continue;
    const id = `gplace-${place.id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`;
    if (found.some((other) => other.id === id)) continue;
    found.push({ id, name, area: areaOf(name, place.shortFormattedAddress ?? place.formattedAddress), lat, lng });
  }
  return found;
}

// Live place search through Google Places, biased to the driver and kept to
// Egypt. If Google refuses or cannot be reached, the fallback (OpenStreetMap)
// searches instead; when both fail the driver gets one friendly message.
// Labels for a coordinate come from the fallback (Places has no reverse lookup).
export class GooglePlacesGeocoder implements Geocoder {
  constructor(
    private readonly fetchJson: FetchJson,
    private readonly apiKey: string,
    private readonly fallback: Geocoder,
  ) {}

  async search(query: string, near?: LatLng): Promise<Destination[]> {
    const q = query.trim();
    if (q.length === 0) return [];
    try {
      const body = await postGoogle(this.fetchJson, PLACES_SEARCH_URL, this.apiKey, PLACES_FIELD_MASK, placesRequestBody(q, near));
      return placesToDestinations(body);
    } catch {
      try {
        return await this.fallback.search(q, near);
      } catch {
        throw new Error(PLACE_SEARCH_OFFLINE);
      }
    }
  }

  describe(position: LatLng): Promise<PlaceLabel | null> {
    return this.fallback.describe(position);
  }
}
