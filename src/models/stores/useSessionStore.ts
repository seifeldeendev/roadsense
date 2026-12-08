import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { persistStorageFor } from './persistStorage';
import type { User, AuthProvider, SignUpDetails } from '../entities';
import type { ProfileChanges } from '../repositories';
import type { Dependencies } from '../di/dependencies';
import { withTimeout } from '../utils/withTimeout';

// How long launch waits to confirm the saved session before carrying on with
// the remembered user (offline, or a slow token refresh).
const RESTORE_TIMEOUT_MS = 4000;

export type ProfileUpdateResult = {
  // The new email needs confirming from the link sent to it before it applies.
  emailChangePending: boolean;
};

// After sign-up: in the app already, or sent to sign in with the new account.
export type SignUpOutcome = 'signed-in' | 'sign-in-required';

export type SessionState = {
  user: User | null;
  hasCompletedOnboarding: boolean;
  hasHydrated: boolean;
  setHasHydrated(): void;
  completeOnboarding(): void;
  signIn(email: string, password: string): Promise<void>;
  signUp(details: SignUpDetails): Promise<SignUpOutcome>;
  signInWithProvider(provider: AuthProvider): Promise<void>;
  updateProfile(changes: ProfileChanges): Promise<ProfileUpdateResult>;
  signOut(): Promise<void>;
  // Confirms the remembered user against the saved session (run once on launch).
  restoreSession(): Promise<void>;
};

export function createSessionStore(deps: Pick<Dependencies, 'auth' | 'storage'> & Partial<Pick<Dependencies, 'analytics'>>) {
  const store = create<SessionState>()(
    persist(
      (set, get) => ({
        user: null,
        hasCompletedOnboarding: false,
        hasHydrated: false,
        setHasHydrated: () => set({ hasHydrated: true }),
        completeOnboarding: () => set({ hasCompletedOnboarding: true }),
        signIn: async (email, password) => {
          const user = await deps.auth.signIn(email, password);
          set({ user });
          deps.analytics?.track('login', { method: 'email' });
        },
        signUp: async (details) => {
          const user = await deps.auth.signUp(details);
          deps.analytics?.track('sign_up', { method: 'email' });
          if (user === null) return 'sign-in-required';
          set({ user });
          return 'signed-in';
        },
        signInWithProvider: async (provider) => {
          const user = await deps.auth.signInWithProvider(provider);
          set({ user });
        },
        updateProfile: async (changes) => {
          const current = get().user;
          if (current === null) return { emailChangePending: false };
          const user = await deps.auth.updateProfile(current, changes);
          set({ user });
          return { emailChangePending: user.email.trim().toLowerCase() !== changes.email.trim().toLowerCase() };
        },
        signOut: async () => {
          await deps.auth.signOut();
          set({ user: null });
        },
        restoreSession: async () => {
          const saved = get().user;
          try {
            const user = await withTimeout(deps.auth.restoreSession(saved), RESTORE_TIMEOUT_MS);
            // A sign-in, sign-out or profile save while this ran is newer: keep it.
            if (get().user !== saved) return;
            set({ user });
          } catch {
            // Offline or slow: keep the remembered user; an ended session is
            // reported later through onSessionEnded.
          }
        },
      }),
      {
        name: 'roadsense.session',
        storage: persistStorageFor(deps.storage),
        partialize: (state) => ({
          user: state.user,
          hasCompletedOnboarding: state.hasCompletedOnboarding,
        }),
        // The route guards wait for this: the remembered user is confirmed
        // (or cleared) before the app decides where to open.
        onRehydrateStorage: () => () => {
          void store
            .getState()
            .restoreSession()
            .finally(() => store.getState().setHasHydrated());
        },
      },
    ),
  );
  // A session that expires or is revoked elsewhere signs the driver out here too.
  deps.auth.onSessionEnded(() => store.setState({ user: null }));
  return store;
}
