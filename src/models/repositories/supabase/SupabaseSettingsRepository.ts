import type { SupabaseClient } from '@supabase/supabase-js';
import type { Settings } from '../../entities';
import type { SettingsRepository } from '../settings-repository';
import { rowToSettings, settingsToRow, USER_SETTINGS_COLUMNS, type UserSettingsRow } from './settingsRow';
import { userFacingError } from './userFacingError';

const LOAD_ERROR = 'Could not load your settings — your saved ones are still in use';
const SAVE_ERROR = 'Could not save your settings to your account — they are kept on this phone';

// public.user_settings: one row per user, created by the sign-up trigger.
export class SupabaseSettingsRepository implements SettingsRepository {
  constructor(private readonly client: SupabaseClient) {}

  async load(userId: string): Promise<Settings | null> {
    const { data, error } = await this.client
      .from('user_settings')
      .select(USER_SETTINGS_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle<UserSettingsRow>();
    if (error !== null) throw userFacingError(error, LOAD_ERROR);
    return data === null ? null : rowToSettings(data);
  }

  async save(userId: string, settings: Settings): Promise<void> {
    // Upsert, so an account whose row is missing gets one (RLS allows inserting your own).
    const { error } = await this.client
      .from('user_settings')
      .upsert({ user_id: userId, ...settingsToRow(settings) }, { onConflict: 'user_id' });
    if (error !== null) throw userFacingError(error, SAVE_ERROR);
  }
}
