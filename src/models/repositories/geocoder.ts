import type { Destination, LatLng } from '../entities';

export type PlaceLabel = { name: string; area: string };

// Turns text into places and coordinates into labels.
export interface Geocoder {
  // Places matching free text, nearest `near` first when given. Rejects with a
  // message for drivers when the search service cannot be reached.
  search(query: string, near?: LatLng): Promise<Destination[]>;
  // A label for a coordinate; null when unknown.
  describe(position: LatLng): Promise<PlaceLabel | null>;
}
