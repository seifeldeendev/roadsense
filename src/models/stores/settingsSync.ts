import type { Settings } from '../entities';
import type { SettingsRepository } from '../repositories';
import { DEFAULT_SETTINGS } from '../utils/constants';
import type { createSessionStore } from './useSessionStore';
import type { createSettingsStore } from './useSettingsStore';
import { whenHydrated } from './whenHydrated';

type SessionStore = ReturnType<typeof createSessionStore>;
type SettingsStore = ReturnType<typeof createSettingsStore>;

// Changes are saved to the account once the driver stops tapping for this long.
export const SETTINGS_SAVE_DEBOUNCE_MS = 1000;

const SETTINGS_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

function pickSettings(state: Settings): Settings {
  const picked: Partial<Record<keyof Settings, unknown>> = {};
  for (const key of SETTINGS_KEYS) picked[key] = state[key];
  return picked as Settings;
}

function sameSettings(a: Settings, b: Settings): boolean {
  return SETTINGS_KEYS.every((key) => a[key] === b[key]);
}

// Keeps the device's settings and the signed-in account's settings in step:
// - signing in (or launching signed in) loads the account's settings over the
//   device's; an account with none saved yet takes the device's;
// - while signed in, changes are saved to the account after a short pause;
// - signing out cancels any pending save and puts the defaults back, so one
//   account's settings never carry over to the next.
// Failures keep the device's copy; the next change or sign-in tries again.
export function syncSettingsWithAccount(
  sessionStore: SessionStore,
  settingsStore: SettingsStore,
  repository: SettingsRepository,
  debounceMs: number = SETTINGS_SAVE_DEBOUNCE_MS,
): () => void {
  let userId: string | null = null;
  // Saves wait until the account's settings have been loaded, so a stale device
  // copy never overwrites them.
  let ready = false;
  let applying = false;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancelPendingSave = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const apply = (settings: Settings) => {
    applying = true;
    try {
      settingsStore.setState(settings);
    } finally {
      applying = false;
    }
  };

  const scheduleSave = (forUser: string) => {
    cancelPendingSave();
    timer = setTimeout(() => {
      timer = undefined;
      if (forUser !== userId) return;
      repository.save(forUser, pickSettings(settingsStore.getState())).catch(() => undefined);
    }, debounceMs);
  };

  const onUserChange = (next: string | null) => {
    if (next === userId) return;
    const previous = userId;
    userId = next;
    ready = false;
    generation += 1;
    cancelPendingSave();
    if (next === null) {
      if (previous !== null) apply({ ...DEFAULT_SETTINGS });
      return;
    }
    const current = generation;
    void whenHydrated(settingsStore)
      .then(() => repository.load(next))
      .then((saved) => {
        if (current !== generation) return;
        ready = true;
        if (saved === null) scheduleSave(next);
        else apply(saved);
      })
      .catch(() => {
        // Offline: keep using the device's settings, and save later changes.
        if (current === generation) ready = true;
      });
  };

  const stopSettings = settingsStore.subscribe((state, previous) => {
    if (applying || !ready || userId === null) return;
    if (sameSettings(state, previous)) return;
    scheduleSave(userId);
  });
  const stopSession = sessionStore.subscribe((state) => onUserChange(state.user?.id ?? null));
  onUserChange(sessionStore.getState().user?.id ?? null);

  return () => {
    cancelPendingSave();
    stopSettings();
    stopSession();
  };
}
