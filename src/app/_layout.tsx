import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
import '../../global.css';
import { AppDependenciesProvider } from '@/models/di/AppDependenciesProvider';
import { SessionGate } from '@/views/components/auth/SessionGate';
import { RootNavigator } from '@/views/components/navigation/RootNavigator';

void SplashScreen.preventAutoHideAsync();

// Root layout: loads fonts and mounts the root providers. Navigation, theme and
// session guards live in the RootNavigator view.
export default function RootLayout() {
  const [fontsLoaded, fontsError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_700Bold,
  });

  return (
    <AppDependenciesProvider>
      <SessionGate ready={fontsLoaded || fontsError !== null}>
        <RootNavigator />
      </SessionGate>
    </AppDependenciesProvider>
  );
}
