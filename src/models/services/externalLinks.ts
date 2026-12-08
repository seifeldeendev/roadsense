import * as Linking from 'expo-linking';

// Opens a link in the app that handles it (Google Maps, the browser…).
// Resolves false when nothing could open it.
export async function openExternalUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
