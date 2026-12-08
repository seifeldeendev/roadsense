import type {
  Analytics,
  AppLifecycle,
  AuthRepository,
  CameraRepository,
  Geocoder,
  HazardRepository,
  KeyValueStorage,
  LocationSources,
  RecentDestinationRepository,
  RouteRepository,
  SettingsRepository,
  TripRepository,
} from '../repositories';
import { ExpoLocationSource } from '../repositories/location';
import { OsrmRouteRepository } from '../repositories/osrm/OsrmRouteRepository';
import { PhotonGeocoder } from '../repositories/geocoding/PhotonGeocoder';
import { GooglePlacesGeocoder } from '../repositories/google/GooglePlacesGeocoder';
import { GoogleRoutesRepository } from '../repositories/google/GoogleRoutesRepository';
import type { FetchJson } from '../repositories/google/googleFetch';
import { RadarCameraRepository } from '../repositories/radars';
import { OfflineRouteRepository } from '../repositories/routes/OfflineRouteRepository';
import { SupabaseAuthRepository } from '../repositories/supabase/SupabaseAuthRepository';
import { SupabaseDestinationCatalog } from '../repositories/supabase/SupabaseDestinationCatalog';
import { SupabaseHazardRepository } from '../repositories/supabase/SupabaseHazardRepository';
import { SupabaseRecentDestinationRepository } from '../repositories/supabase/SupabaseRecentDestinationRepository';
import { SupabaseSettingsRepository } from '../repositories/supabase/SupabaseSettingsRepository';
import { SupabaseTripRepository } from '../repositories/supabase/SupabaseTripRepository';
import { unconfiguredBackend } from '../repositories/supabase/unconfigured';
import { appAnalytics } from '../services/analytics';
import { subscribeToAppActivity } from '../services/appLifecycle';
import { readFileBytes } from '../services/fileBytes';
import { getSupabaseClient } from '../services/supabase';
import { googleMapsApiKey } from '../services/googleMapsKey';
import { deviceStorage } from '../services/keyValueStorage';
import { describePlace } from '../services/geocoding';
import { getCurrentLocation, requestLocationPermission } from '../services/gps';

// Everything the stores and viewmodels need from the outside world, as interfaces.
export type Dependencies = {
  auth: AuthRepository;
  cameras: CameraRepository;
  hazards: HazardRepository;
  trips: TripRepository;
  settings: SettingsRepository;
  routes: RouteRepository;
  // The signed-in driver's recent destinations.
  recents: RecentDestinationRepository;
  location: LocationSources;
  geocoder: Geocoder;
  lifecycle: AppLifecycle;
  // Saved app state (session, settings, theme, recent routes).
  storage: KeyValueStorage;
  // Product events to Google Analytics 4 (no-op when not configured).
  analytics: Analytics;
};

// The account-backed repositories: Supabase when the build is configured for
// it (EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY). A build without that configuration
// gets repositories that fail with a friendly configuration error — never fake
// data.
function accountRepositories(supabase: ReturnType<typeof getSupabaseClient>) {
  if (supabase === null) return unconfiguredBackend();
  return {
    auth: new SupabaseAuthRepository(supabase, readFileBytes),
    settings: new SupabaseSettingsRepository(supabase),
    hazards: new SupabaseHazardRepository(supabase),
    trips: new SupabaseTripRepository(supabase),
    recents: new SupabaseRecentDestinationRepository(supabase),
  };
}

const fetchJson: FetchJson = (url, init) => fetch(url, init);

// Road routing from the Google Routes API (live-traffic ETA) when a key is set,
// else OSRM; a straight-line estimate when neither can be reached. The
// destination list comes from the Supabase catalog when there is one.
function routesWithCatalog(supabase: ReturnType<typeof getSupabaseClient>): RouteRepository {
  const osrm = new OsrmRouteRepository(new OfflineRouteRepository());
  const routes = googleMapsApiKey.length > 0 ? new GoogleRoutesRepository(fetchJson, googleMapsApiKey, osrm) : osrm;
  return supabase !== null ? new SupabaseDestinationCatalog(supabase, routes) : routes;
}

// Place search from Google Places when a key is set, OpenStreetMap otherwise
// (and as Google's fallback).
function placeSearch(): Geocoder {
  const osm = new PhotonGeocoder((url, init) => fetch(url, init), describePlace);
  return googleMapsApiKey.length > 0 ? new GooglePlacesGeocoder(fetchJson, googleMapsApiKey, osm) : osm;
}

// The production wiring; tests pass fakes for the parts they exercise.
// Radars stay on the bundled offline database.
export function createDependencies(overrides: Partial<Dependencies> = {}): Dependencies {
  const supabase = getSupabaseClient();
  const account = accountRepositories(supabase);
  return {
    auth: overrides.auth ?? account.auth,
    cameras: overrides.cameras ?? new RadarCameraRepository(),
    hazards: overrides.hazards ?? account.hazards,
    trips: overrides.trips ?? account.trips,
    settings: overrides.settings ?? account.settings,
    routes: overrides.routes ?? routesWithCatalog(supabase),
    recents: overrides.recents ?? account.recents,
    location: overrides.location ?? {
      requestPermission: requestLocationPermission,
      currentPosition: getCurrentLocation,
      device: (limitFor) => new ExpoLocationSource(limitFor),
    },
    geocoder: overrides.geocoder ?? placeSearch(),
    lifecycle: overrides.lifecycle ?? { subscribe: subscribeToAppActivity },
    storage: overrides.storage ?? deviceStorage,
    analytics: overrides.analytics ?? appAnalytics,
  };
}
