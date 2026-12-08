import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTabBarSpace } from '@/views/components/navigation';
import { IconButton, Screen } from '@/views/components/ui';
import {
  CameraMarker,
  HazardMarker,
  RoadMap,
  useMarkerList,
  type RoadMapHandle,
} from '@/views/components/mapkit';
import { spacing } from '@/views/theme/tokens';
import { MapFilterBar } from '../../components/map/MapFilterBar';
import {
  LiveMapEmptyOverlay,
  LiveMapErrorOverlay,
  LiveMapLoadingOverlay,
} from '../../components/map/LiveMapOverlays';
import { MapBottomBar } from '../../components/map/MapBottomBar';
import { useLiveMapViewModel, type MapFilterChipVm } from '@/viewmodels/map/useLiveMapViewModel';

const EMPTY_MESSAGE = 'No cameras or hazards match these filters';
// Above the bottom card (which itself sits above the floating tab bar).
const FAB_ABOVE_CARD = 132;

export default function LiveMapScreen() {
  const vm = useLiveMapViewModel();
  const tabBarSpace = useTabBarSpace();
  const mapRef = useRef<RoadMapHandle | null>(null);
  // Capped and in a stable order, so updates don't reorder (and re-create) markers.
  const cameraMarkers = useMarkerList(vm.visibleCameras);
  const hazardMarkers = useMarkerList(vm.visibleHazards);
  const [recentreCount, setRecentreCount] = useState(0);
  const hasFittedRef = useRef(false);
  const lastChipsRef = useRef<readonly MapFilterChipVm[] | null>(null);
  const lastRecentreRef = useRef(0);

  useEffect(() => {
    // The drawn points track the viewport, so their list changes on every pan;
    // the map only re-fits on first load, a filter change or Recentre.
    const firstLoad = !hasFittedRef.current && vm.fitCoords.length > 0;
    const chipsChanged = lastChipsRef.current !== null && lastChipsRef.current !== vm.chips;
    const recentred = recentreCount !== lastRecentreRef.current;
    if (!firstLoad && !chipsChanged && !recentred) return;
    if (firstLoad) hasFittedRef.current = true;
    lastChipsRef.current = vm.chips;
    lastRecentreRef.current = recentreCount;
    if (vm.fitCoords.length > 0) mapRef.current?.fit(vm.fitCoords);
  }, [vm.fitCoords, vm.chips, recentreCount]);

  return (
    <Screen padded={false}>
      <RoadMap
        ref={mapRef}
        initialRegion={vm.frame}
        mapType={vm.mapType}
        showsTraffic={vm.showTraffic}
        onRegionChange={(region) => {
          // Map-load events report the initial region, not a user pan, so point
          // tracking starts only after the first fit has happened.
          if (hasFittedRef.current) vm.onRegionChange(region);
        }}
      >
        {cameraMarkers.map((camera) => (
          <CameraMarker
            key={camera.id}
            id={camera.id}
            lat={camera.lat}
            lng={camera.lng}
            roadName={camera.roadName}
            speedLimitKmh={camera.speedLimitKmh}
            type={camera.type}
          />
        ))}
        {hazardMarkers.map((hazard) => (
          <HazardMarker
            key={hazard.id}
            id={hazard.id}
            lat={hazard.lat}
            lng={hazard.lng}
            kind={hazard.type}
            onCalloutPress={vm.openReport}
          />
        ))}
      </RoadMap>

      <MapFilterBar chips={vm.chips} onToggle={vm.toggleFilter} />

      <View className="absolute right-lg" style={{ bottom: tabBarSpace + spacing.md + FAB_ABOVE_CARD }}>
        <IconButton
          icon="crosshairs-gps"
          surface="glass"
          accessibilityLabel="Recentre map"
          onPress={() => {
            vm.recentre();
            setRecentreCount((count) => count + 1);
          }}
        />
      </View>

      <MapBottomBar summaryLine={vm.summaryLine} onPlanRoute={vm.planRoute} bottomInset={tabBarSpace + spacing.md} />

      {vm.isLoading && vm.fitCoords.length === 0 ? (
        <LiveMapLoadingOverlay label="Loading cameras and hazards…" />
      ) : null}
      {vm.error !== null ? (
        <LiveMapErrorOverlay message={vm.error} onRetry={vm.retry} />
      ) : null}
      {!vm.isLoading && vm.error === null && !vm.hasMarkers ? (
        <LiveMapEmptyOverlay message={EMPTY_MESSAGE} onReset={vm.resetFilters} />
      ) : null}
    </Screen>
  );
}
