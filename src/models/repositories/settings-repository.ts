import type { Settings } from '../entities';

// A signed-in driver's settings, kept with their account so they follow the
// driver to another phone. The device keeps its own copy for instant, offline use.
export interface SettingsRepository {
  // The account's saved settings, or null when it has none yet.
  load(userId: string): Promise<Settings | null>;
  save(userId: string, settings: Settings): Promise<void>;
}
