// Regression: radar markers must be drawn on the map at first open, with no GPS
// fix (central Cairo): as bubble views on iPhone (Apple Maps shows them
// directly), and on Android as native image markers: a bundled PNG, no React
// child views to snapshot (those came out blank there) and no view tracking.
import { act, screen } from '@testing-library/react-native';
import { afterEach, expect, jest, test } from '@jest/globals';
import { renderRouter } from 'expo-router/testing-library';
import { markerImages } from '@/views/components/mapkit/markerImages';
import type React from 'react';

jest.mock('expo-router/native-tabs', () => require('../test-support/nativeTabsMock'));
jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@expo-google-fonts/inter', () => ({
  Inter_400Regular: 'Inter_400Regular',
  Inter_500Medium: 'Inter_500Medium',
  Inter_700Bold: 'Inter_700Bold',
  useFonts: () => [true, null],
}));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: async () => undefined,
  hideAsync: async () => undefined,
}));
jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
  useVerticalBarEdgeIOS: () => null,
}));
jest.mock('expo-speech', () => ({
  speak: () => undefined,
  stop: () => undefined,
}));
jest.mock('@expo/vector-icons', () => {
  const NullGlyph = () => null;
  return {
    MaterialCommunityIcons: NullGlyph,
    Ionicons: NullGlyph,
    Feather: NullGlyph,
    AntDesign: NullGlyph,
    EvilIcons: NullGlyph,
    Entypo: NullGlyph,
    SimpleLineIcons: NullGlyph,
    FontAwesome: NullGlyph,
    MaterialIcons: NullGlyph,
    Octicons: NullGlyph,
    Zocial: NullGlyph,
    Foundation: NullGlyph,
    Fontisto: NullGlyph,
  };
});
// The map stand-in exposes each marker's props and children.
jest.mock('react-native-maps', () => {
  const React = require('react');
  const RN = require('react-native');
  const MapView = (props: { children?: React.ReactNode }) =>
    React.createElement(RN.View, { testID: 'map-view' }, props.children);
  const Marker = (props: { children?: React.ReactNode; title?: string; image?: unknown; tracksViewChanges?: boolean }) =>
    React.createElement(
      RN.View,
      {
        testID: 'map-marker',
        markerTitle: props.title,
        markerImage: props.image,
        tracksViewChanges: props.tracksViewChanges,
      },
      props.children,
    );
  const Polyline = () => null;
  return { __esModule: true, default: MapView, Marker, Polyline, PROVIDER_GOOGLE: 'google' };
});
// No GPS fix: location permission is refused, so the map opens on central Cairo.
jest.mock('./support/fakeLocation', () => {
  const actual = jest.requireActual<typeof import('./support/fakeLocation')>('./support/fakeLocation');
  return {
    ...actual,
    fakeLocation: () => ({
      requestPermission: async () => false,
      currentPosition: async () => null,
      device: () => actual.fakeLocation().device(() => 0),
    }),
  };
});
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const RN = require('react-native');
  const INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
  const FRAME = { x: 0, y: 0, width: 390, height: 844 };
  const SafeAreaInsetsContext = React.createContext(INSETS);
  const SafeAreaFrameContext = React.createContext(FRAME);
  return {
    SafeAreaProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(
        SafeAreaFrameContext.Provider,
        { value: FRAME },
        React.createElement(SafeAreaInsetsContext.Provider, { value: INSETS }, children),
      ),
    SafeAreaView: (props: { children?: React.ReactNode; style?: unknown }) =>
      React.createElement(RN.View, { style: props.style }, props.children),
    SafeAreaInsetsContext,
    SafeAreaFrameContext,
    initialWindowMetrics: null,
    useSafeAreaInsets: () => React.useContext(SafeAreaInsetsContext),
    useSafeAreaFrame: () => React.useContext(SafeAreaFrameContext),
  };
});

const RADAR_TITLES = new Set([
  'Speed camera',
  'Average speed camera',
  'Red light camera',
  'Police',
  'Speed bump',
  'Speed bump zone',
]);

const MARKER_PNGS = Object.values(markerImages).flatMap((set) => [set.light, set.dark]);

function radarMarkers() {
  return screen
    .queryAllByTestId('map-marker')
    .filter((marker) => RADAR_TITLES.has(marker.props.markerTitle as string));
}

async function advance(ms: number): Promise<void> {
  for (let elapsed = 0; elapsed < ms; elapsed += 250) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(250);
    });
  }
}

async function openDriveTabWithoutFix() {
  globalThis.fetch = jest.fn(() => Promise.reject(new Error('offline in tests'))) as unknown as typeof fetch;
  const production = require('../src/models/di/production');
  production.useSessionStore.setState({
    user: { id: 'driver-demo', name: 'Demo driver', email: 'demo@roadsense.app' },
    hasCompletedOnboarding: true,
    hasHydrated: true,
  });
  await renderRouter({ appDir: 'src/app', overrides: {} }, { initialUrl: '/drive' });
  await advance(6000);
  expect(production.useDriveStore.getState().currentLocation).toBeNull();
}

afterEach(() => {
  jest.restoreAllMocks();
});

test('iPhone: radar markers are on the map at first open with no GPS fix, as bubble views', async () => {
  await openDriveTabWithoutFix();
  const radars = radarMarkers();
  expect(radars.length).toBeGreaterThan(0);
  for (const marker of radars) {
    // Apple Maps shows the marker's view itself, so it keeps the bubble view.
    expect(marker.props.markerImage).toBeUndefined();
    expect(marker.children).toHaveLength(1);
  }
  expect(screen.getAllByLabelText(/^(Speed camera|Average speed camera|Red light camera|Police|Speed bump)/).length).toBeGreaterThan(0);
});

test('Android: radar markers are on the map at first open with no GPS fix, as native image markers', async () => {
  jest.spyOn(require('../src/views/components/mapkit/markerImage'), 'usesImageMarkers').mockReturnValue(true);
  await openDriveTabWithoutFix();
  const radars = radarMarkers();
  expect(radars.length).toBeGreaterThan(0);
  for (const marker of radars) {
    // One of the generated marker PNGs.
    expect(MARKER_PNGS).toContain(marker.props.markerImage);
    // Nothing for Android to snapshot, and nothing re-captured per frame.
    expect(marker.children).toHaveLength(0);
    expect(marker.props.tracksViewChanges).toBe(false);
  }
});
