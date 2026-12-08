import type { Destination, Hazard, Settings, Trip, User } from '../../entities';
import type { AuthRepository } from '../auth-repository';
import type { HazardRepository } from '../hazard-repository';
import type { RecentDestinationRepository } from '../recent-destination-repository';
import type { SettingsRepository } from '../settings-repository';
import type { TripRepository } from '../trip-repository';
import { FriendlyError } from './userFacingError';

// What a driver sees when the build has no Supabase configuration
// (EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY): a clear error,
// never fake data.
export const CONFIGURATION_ERROR =
  "RoadSense can't connect to its server — this version of the app is missing its connection settings. Please install the latest version.";

const fail = (): Promise<never> => Promise.reject(new FriendlyError(CONFIGURATION_ERROR));

// Account-backed repositories for a build with no backend: every request fails
// with CONFIGURATION_ERROR. Launch still works (there is simply no session), so
// the sign-in screen can show the error.
export function unconfiguredBackend(): {
  auth: AuthRepository;
  settings: SettingsRepository;
  hazards: HazardRepository;
  trips: TripRepository;
  recents: RecentDestinationRepository;
} {
  return {
    auth: {
      signIn: fail,
      signUp: fail,
      checkUsername: fail,
      signInWithProvider: fail,
      updateProfile: fail,
      signOut: async () => undefined,
      restoreSession: async (): Promise<User | null> => null,
      onSessionEnded: () => () => undefined,
    },
    settings: { load: fail as () => Promise<Settings | null>, save: fail },
    hazards: {
      getActive: fail as () => Promise<Hazard[]>,
      report: fail,
      vote: fail,
      withdrawVote: fail,
    },
    trips: { list: fail as () => Promise<Trip[]>, getById: fail, save: fail },
    recents: { list: fail as () => Promise<Destination[]>, remember: fail },
  };
}
