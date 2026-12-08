import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSessionGateViewModel } from '@/viewmodels/auth/useSessionGateViewModel';
import { useThemePreference } from '@/viewmodels/settings/useAppSettingsViewModel';
import { themeVars } from '@/views/theme/cssVars';
import { ThemeProvider } from '@/views/theme/ThemeProvider';
import { nativeTypography } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import { BrandSplash } from '@/views/screens/onboarding/BrandSplash';

// The app's root stack: themed chrome, the routes each session state may reach
// (guards come from the session gate viewmodel) and the brand splash on top.
// Rendered inside the providers, so the saved theme preference comes from the app's stores.
export function RootNavigator() {
  const preference = useThemePreference();
  return (
    <ThemeProvider preference={preference}>
      <ThemedChrome />
    </ThemeProvider>
  );
}

function ThemedChrome() {
  const { colors, scheme } = useTheme();
  const access = useSessionGateViewModel();
  const [splashShown, setSplashShown] = useState(true);
  const hideSplash = useCallback(() => setSplashShown(false), []);
  // Palette as CSS variables so NativeWind classes (bg-canvas, text-ink…) follow the theme.
  const palette = useMemo(() => themeVars(colors), [colors]);

  return (
    <View style={[{ flex: 1 }, palette]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.canvas },
          headerTintColor: colors.ink,
          headerTitleStyle: {
            ...nativeTypography.stackHeaderTitle,
            color: colors.ink,
          },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Protected guard={access.canOnboard}>
          <Stack.Screen name="(onboarding)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={access.canSignIn}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={access.canUseApp}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="alert"
            options={{ presentation: 'transparentModal', headerShown: false, animation: 'fade' }}
          />
          <Stack.Screen name="settings/profile" options={{ title: 'Profile' }} />
          <Stack.Screen name="settings/alerts" options={{ title: 'Alerts' }} />
          <Stack.Screen name="settings/map" options={{ title: 'Map & layers' }} />
          <Stack.Screen name="settings/sound" options={{ title: 'Sound & voice' }} />
          <Stack.Screen name="settings/drive-screen" options={{ title: 'Drive screen' }} />
          <Stack.Screen name="settings/appearance" options={{ title: 'Appearance' }} />
          <Stack.Screen name="report/[id]" options={{ title: 'Report details' }} />
          <Stack.Screen name="route-preview" options={{ headerShown: false }} />
          <Stack.Screen name="trip/[id]" options={{ title: 'Trip details' }} />
        </Stack.Protected>
      </Stack>
      {splashShown && (
        <BrandSplash onFinished={hideSplash} />
      )}
    </View>
  );
}
