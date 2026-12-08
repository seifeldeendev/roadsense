import type { Destination } from '../entities';
import type { RecentDestinationRepository } from '../repositories';
import type { createHazardStore } from './useHazardStore';
import type { createRouteStore } from './useRouteStore';
import type { createSessionStore } from './useSessionStore';
import type { createTripStore } from './useTripStore';
import { whenHydrated } from './whenHydrated';

type AccountStores = {
  session: ReturnType<typeof createSessionStore>;
  hazards: ReturnType<typeof createHazardStore>;
  trips: ReturnType<typeof createTripStore>;
  routes: ReturnType<typeof createRouteStore>;
};

// Keeps the account's data in step with who is signed in:
// - hazard reports and trips belong to the session: they are dropped on
//   sign-out and on a switch of account, and hazards are fetched again for the
//   signed-in driver (guests get none; trips load when their screen opens);
// - recent destinations follow the account: signing in loads them (an account
//   with none yet takes this phone's), each new choice is remembered while
//   signed in, and signing out clears them from the phone.
export function syncAccountData(stores: AccountStores, recents: RecentDestinationRepository): () => void {
  let userId: string | null = null;
  let generation = 0;
  let applying = false;

  const applyRecent = (recent: Destination[]) => {
    applying = true;
    try {
      stores.routes.setState({ recent });
    } finally {
      applying = false;
    }
  };

  const loadRecents = (forUser: string, current: number) => {
    void whenHydrated(stores.routes)
      .then(() => recents.list(forUser))
      .then(async (saved) => {
        if (current !== generation) return;
        if (saved.length > 0) {
          applyRecent(saved);
          return;
        }
        // A new account starts from this phone's recents, oldest first so the
        // newest ends up on top.
        for (const destination of [...stores.routes.getState().recent].reverse()) {
          if (current !== generation) return;
          await recents.remember(forUser, destination);
        }
      })
      .catch(() => {
        // Offline: keep this phone's recents; new choices are still remembered.
      });
  };

  const onUserChange = (next: string | null) => {
    if (next === userId) return;
    const previous = userId;
    userId = next;
    generation += 1;
    // Signing out or switching accounts drops the old account's data. The
    // remembered user arriving at launch is no switch: anything already loaded
    // was loaded for that same session.
    if (previous !== null) {
      stores.hazards.getState().clear();
      stores.trips.getState().clear();
    }
    if (next === null) {
      if (previous !== null) applyRecent([]);
      return;
    }
    void stores.hazards.getState().load();
    loadRecents(next, generation);
  };

  const stopRoutes = stores.routes.subscribe((state, previous) => {
    if (applying || userId === null) return;
    const chosen = state.recent[0];
    if (chosen === undefined || chosen.id === previous.recent[0]?.id) return;
    recents.remember(userId, chosen).catch(() => undefined);
  });
  const stopSession = stores.session.subscribe((state) => onUserChange(state.user?.id ?? null));
  onUserChange(stores.session.getState().user?.id ?? null);

  return () => {
    stopRoutes();
    stopSession();
  };
}
