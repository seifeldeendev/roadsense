import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import MapView, {
  PROVIDER_GOOGLE,
  type Camera,
  type Provider,
  type Region,
} from 'react-native-maps';
import { useTheme, useThemedStyles, type ResolvedTheme } from '@/views/theme/useTheme';
import { darkMapStyle, lightMapStyle } from '@/views/theme/mapStyles';
import { spacing } from '@/views/theme/tokens';
import type { MapFrame } from '@/models/entities';

export type FollowPoint = { lat: number; lng: number; heading: number };

export type RoadMapHandle = {
  fit: (coordinates: { lat: number; lng: number }[]) => void;
};

type RoadMapProps = {
  // Where the map opens. Read once: later values are ignored (move the map
  // with fit() or followPoint instead), so a parent re-render never moves it.
  initialRegion?: MapFrame;
  children?: ReactNode;
  followPoint?: FollowPoint | null;
  scrollEnabled?: boolean;
  zoomEnabled?: boolean;
  rotateEnabled?: boolean;
  mapType?: 'standard' | 'satellite';
  showsTraffic?: boolean;
  // Keeps north at the top instead of rotating the map with the heading.
  northUp?: boolean;
  // Called with the map centre whenever the user finishes panning or zooming.
  onCenterChange?: (center: { lat: number; lng: number }) => void;
  // Called with the visible region (centre and span) whenever a pan or zoom ends.
  onRegionChange?: (region: MapFrame) => void;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<RoadMapHandle>;
};

type MapViewInstance = InstanceType<typeof MapView>;

// Each phone's own map: Apple Maps on iPhone (works in Expo Go, no SDK or key),
// Google Maps on Android (the only map react-native-maps has there).
const mapProvider: Provider = Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined;

const DRIVE_PITCH = 45;
const STREET_LEVEL_DELTA = { latitudeDelta: 0.01, longitudeDelta: 0.01 };
// The follow camera moves at most once a second (about one GPS fix), animating
// across that second so the motion is continuous; fixes in between are folded
// into the next move. Moves smaller than these are skipped altogether.
const FOLLOW_INTERVAL_MS = 1000;
const FOLLOW_MIN_MOVE_M = 2;
const FOLLOW_MIN_TURN_DEG = 3;
const METRES_PER_DEGREE = 111_320;

// The two styles are module constants: the same arrays on every render, so the
// map never receives a "new" style (Google Maps restyles the whole map for one).
const MAP_STYLES = { dark: darkMapStyle, light: lightMapStyle } as const;

function followCamera(point: FollowPoint, northUp: boolean): Partial<Camera> {
  return {
    center: { latitude: point.lat, longitude: point.lng },
    heading: northUp ? 0 : point.heading,
    pitch: DRIVE_PITCH,
    // Google honours zoom, Apple Maps reads the altitude equivalent.
    zoom: 16,
    altitude: 750,
  };
}

function movedM(a: FollowPoint, b: FollowPoint): number {
  const dLat = (a.lat - b.lat) * METRES_PER_DEGREE;
  const dLng = (a.lng - b.lng) * METRES_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

function turnedDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function RoadMap({
  initialRegion,
  children,
  followPoint = null,
  scrollEnabled = true,
  zoomEnabled = true,
  rotateEnabled = true,
  mapType = 'standard',
  showsTraffic = false,
  northUp = false,
  onCenterChange,
  onRegionChange,
  ref,
}: RoadMapProps) {
  const { scheme } = useTheme();
  const styles = useThemedStyles(roadMapStyles, undefined);
  const mapRef = useRef<MapViewInstance | null>(null);
  // Frozen at mount: a changing initialRegion (it is often derived from the GPS
  // fix) would otherwise be re-sent to the native map on every render.
  const [startRegion] = useState(initialRegion);

  useImperativeHandle(
    ref,
    () => ({
      fit: (coordinates) => {
        if (coordinates.length === 0) return;
        // A single point (the driver) gets a street-level view instead of maximum zoom.
        if (coordinates.length === 1) {
          mapRef.current?.animateToRegion(
            { latitude: coordinates[0].lat, longitude: coordinates[0].lng, ...STREET_LEVEL_DELTA },
            500,
          );
          return;
        }
        mapRef.current?.fitToCoordinates(
          coordinates.map((c) => ({ latitude: c.lat, longitude: c.lng })),
          { edgePadding: styles.edgePadding, animated: true },
        );
      },
    }),
    [styles],
  );

  // Follow camera, throttled (see FOLLOW_INTERVAL_MS).
  const lat = followPoint?.lat ?? null;
  const lng = followPoint?.lng ?? null;
  const heading = followPoint?.heading ?? null;
  const follow = useRef<{ last: FollowPoint | null; lastNorthUp: boolean; lastAt: number; timer: ReturnType<typeof setTimeout> | null }>({
    last: null,
    lastNorthUp: northUp,
    lastAt: 0,
    timer: null,
  });
  useEffect(() => {
    const state = follow.current;
    if (lat === null || lng === null || heading === null) {
      state.last = null;
      return;
    }
    const target = { lat, lng, heading };
    const move = () => {
      state.timer = null;
      state.last = target;
      state.lastNorthUp = northUp;
      state.lastAt = Date.now();
      mapRef.current?.animateCamera(followCamera(target, northUp), { duration: FOLLOW_INTERVAL_MS });
    };
    const last = state.last;
    if (
      last !== null &&
      state.lastNorthUp === northUp &&
      movedM(last, target) < FOLLOW_MIN_MOVE_M &&
      turnedDeg(last.heading, target.heading) < FOLLOW_MIN_TURN_DEG
    ) {
      return;
    }
    if (state.timer !== null) clearTimeout(state.timer);
    const wait = FOLLOW_INTERVAL_MS - (Date.now() - state.lastAt);
    if (wait <= 0) move();
    else state.timer = setTimeout(move, wait);
  }, [lat, lng, heading, northUp]);
  useEffect(
    () => () => {
      if (follow.current.timer !== null) clearTimeout(follow.current.timer);
    },
    [],
  );

  // One stable handler reading the latest callbacks, so a parent re-render does
  // not hand the native map a new function.
  const handlers = useRef({ onCenterChange, onRegionChange });
  useEffect(() => {
    handlers.current = { onCenterChange, onRegionChange };
  }, [onCenterChange, onRegionChange]);
  const handleRegionChangeComplete = useCallback((next: Region) => {
    handlers.current.onCenterChange?.({ lat: next.latitude, lng: next.longitude });
    handlers.current.onRegionChange?.(next);
  }, []);
  const listensToRegion = onCenterChange !== undefined || onRegionChange !== undefined;

  return (
    <MapView
      ref={mapRef}
      style={styles.base}
      provider={mapProvider}
      // Uncontrolled: no `region` prop to fight the user's gestures or the
      // follow camera; everything after the start is imperative.
      initialRegion={startRegion}
      mapType={mapType}
      showsTraffic={showsTraffic}
      onRegionChangeComplete={listensToRegion ? handleRegionChangeComplete : undefined}
      // The grayscale style only applies to the drawn map, not satellite imagery.
      customMapStyle={mapType === 'standard' ? MAP_STYLES[scheme] : undefined}
      // Apple Maps ignores customMapStyle; this keeps it in the app's light/dark scheme.
      userInterfaceStyle={scheme}
      showsCompass={false}
      showsMyLocationButton={false}
      showsUserLocation={false}
      showsIndoors={false}
      showsBuildings={false}
      // Android: tapping a marker would otherwise pan the map to it, ending in a
      // region change that reloads the markers around the new centre.
      moveOnMarkerPress={false}
      toolbarEnabled={false}
      scrollEnabled={scrollEnabled}
      zoomEnabled={zoomEnabled}
      rotateEnabled={rotateEnabled}
      pitchEnabled={rotateEnabled}
    >
      {children}
    </MapView>
  );
}

function roadMapStyles(_theme: ResolvedTheme) {
  return StyleSheet.create({
    base: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    edgePadding: { top: spacing.xxxl, right: spacing.xxxl, bottom: spacing.xxxl, left: spacing.xxxl },
  });
}
