import type { LatLng } from '@/models/entities';
import { googleMapsDirectionsUrl } from '@/models/logic/routes/googleMapsLink';
import { openExternalUrl } from '@/models/services/externalLinks';

export const GOOGLE_MAPS_UNAVAILABLE = "Couldn't open Google Maps on this phone";

// Hands the route to Google Maps (the app, or the website). Resolves to a
// message for the driver when nothing could open it, else null.
export async function openInGoogleMaps(destination: LatLng, origin: LatLng | null): Promise<string | null> {
  const opened = await openExternalUrl(googleMapsDirectionsUrl(destination, origin));
  return opened ? null : GOOGLE_MAPS_UNAVAILABLE;
}
