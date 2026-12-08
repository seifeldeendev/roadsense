import { act, renderHook, waitFor } from '@testing-library/react-native';
import { expect, jest, test } from '@jest/globals';
import { createElement, type ReactNode } from 'react';
import type { Camera } from '@/models/entities';
import { createDependencies } from '@/models/di/dependencies';
import { useDriveControlsViewModel } from '@/viewmodels/drive/useDriveControlsViewModel';
import { createStores } from '@/models/stores/createStores';
import { DependenciesProvider } from '@/models/di/DependenciesProvider';
import { fakeCameraRepository } from '../test-support/fakeCameraRepository';

jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const camera = (id: string, lat: number, lng: number, roadName: string): Camera => ({
  id,
  lat,
  lng,
  roadName,
  heading: null,
  speedLimitKmh: 60,
  type: 'fixed',
});

test('before a drive, the road name follows the phone’s GPS fix', async () => {
  const dependencies = createDependencies({});
  const demoStart = { lat: 30.072, lng: 31.335 };
  const cameras = fakeCameraRepository([
    camera('a', demoStart.lat, demoStart.lng, 'Salah Salem'),
    camera('b', 30.2, 31.5, 'Planned Road'),
  ]);
  const withCameras = { ...dependencies, cameras };
  const stores = createStores(withCameras);
  // Saved settings load asynchronously; let them land before setting the ones under test.
  await stores.useSettingsStore.persist.rehydrate();
  stores.useSettingsStore.setState({ showRoadName: true });
  stores.useDriveStore.getState().setCurrentLocation(demoStart);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(DependenciesProvider, { dependencies: withCameras, stores }, children);

  const { result } = await renderHook(() => useDriveControlsViewModel(), { wrapper });
  await waitFor(() => expect(result.current.roadName).toBe('Salah Salem'));

  await act(() => {
    stores.useDriveStore.getState().setCurrentLocation({ lat: 30.2, lng: 31.5 });
  });
  await waitFor(() => expect(result.current.roadName).toBe('Planned Road'));
});
