import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { subscribeToAppActivity } from './appLifecycle';
import { deviceStorage } from './keyValueStorage';

// The project's URL and public anon key, inlined by Expo from .env at build
// time. Each must be read as a literal `process.env.EXPO_PUBLIC_…` property for
// the inlining to work. Both are public by design: row-level security guards
// the data, not the key.
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null | undefined;

// The app's one Supabase client, or null when the build has no Supabase
// configuration (account features then report a configuration error).
export function getSupabaseClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    client = null;
    return client;
  }
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      // The session is saved in the device's key-value storage, so a signed-in
      // driver stays signed in across restarts.
      storage: deviceStorage,
      autoRefreshToken: true,
      persistSession: true,
      // No OAuth redirects come back into a native app through a URL here.
      detectSessionInUrl: false,
    },
  });
  // On native, refresh the token only while the app is on screen: timers do
  // not run reliably in the background, and a resumed app refreshes at once.
  if (Platform.OS !== 'web') {
    const auth = client.auth;
    subscribeToAppActivity((activity) => {
      if (activity === 'active') void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    });
  }
  return client;
}
