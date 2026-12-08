import type { LatLng } from '../../entities';

// A Google Maps driving-directions link (the universal "api=1" URL): opens the
// Google Maps app when installed, the website otherwise. No key needed.
// https://developers.google.com/maps/documentation/urls/get-started
export function googleMapsDirectionsUrl(destination: LatLng, origin: LatLng | null = null): string {
  const point = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const params = [`api=1`, `destination=${point(destination)}`, `travelmode=driving`];
  if (origin !== null) params.splice(1, 0, `origin=${point(origin)}`);
  return `https://www.google.com/maps/dir/?${params.join('&')}`;
}
