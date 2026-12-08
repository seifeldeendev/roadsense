// The Google Maps Platform key for Places API (New) and the Routes API, from
// EXPO_PUBLIC_GOOGLE_MAPS_API_KEY (read as a literal property so Expo inlines it).
// It ships inside the app, so restrict it in Google Cloud to those APIs.
// Empty under Jest (tests never call Google) and when not configured: the app
// then searches OpenStreetMap and routes with OSRM.
export const googleMapsApiKey: string =
  process.env.JEST_WORKER_ID !== undefined ? '' : (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '').trim();
