import type { AuthProvider, SignUpDetails, User, UsernameCheck } from '../entities';
import type { Unsubscribe } from './location-source';

// What the Profile screen can change. Username and gender are set once at
// sign-up and are permanent (the database refuses to change them).
export type ProfileChanges = Pick<User, 'email' | 'phone' | 'avatarUri'> & { firstName: string; lastName: string };

export interface AuthRepository {
  signIn(email: string, password: string): Promise<User>;
  // The new user, signed in; or null when the account was created without a
  // session (the driver then signs in themselves).
  signUp(details: SignUpDetails): Promise<User | null>;
  // Whether a username is valid and free (the driver's own counts as free),
  // with free alternatives when it is taken.
  checkUsername(candidate: string): Promise<UsernameCheck>;
  signInWithProvider(provider: AuthProvider): Promise<User>;
  // Saves the changes and returns the user as stored. An email change that
  // still needs confirming leaves the returned email unchanged.
  updateProfile(user: User, changes: ProfileChanges): Promise<User>;
  signOut(): Promise<void>;
  // On launch: the signed-in user behind the saved session, or null when there
  // is none. `saved` is the user the app remembered from its last run.
  restoreSession(saved: User | null): Promise<User | null>;
  // Called when the session ends without the driver signing out (it expired or
  // was revoked elsewhere).
  onSessionEnded(listener: () => void): Unsubscribe;
}
