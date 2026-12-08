import { memo, useCallback } from 'react';
import { Marker } from 'react-native-maps';
import type { CameraType } from '@/models/entities';
import { fixedPointIcon } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import { MarkerCanvas } from './MarkerCanvas';
import { CENTRE, DIMMED_OPACITY, bubbleImage, usesImageMarkers } from './markerImage';

const TYPE_LABEL: Record<CameraType, string> = {
  fixed: 'Speed camera',
  average: 'Average speed camera',
  red_light: 'Red light camera',
  police: 'Police',
  speed_bump: 'Speed bump',
  bump_zone: 'Speed bump zone',
};

type CameraMarkerProps = {
  id: string;
  lat: number;
  lng: number;
  roadName: string;
  speedLimitKmh: number;
  type?: CameraType;
  dimmed?: boolean;
  // Called with the camera's id, so callers can pass one stable function.
  onPress?: (id: string) => void;
  onCalloutPress?: (id: string) => void;
};

// A fixed road point from the database: speed camera, police post or speed bump.
// Android: a bundled PNG (no React children); iPhone: the bubble view. Memoised
// on primitive props so a GPS tick re-renders no marker.
export const CameraMarker = memo(function CameraMarker({
  id,
  lat,
  lng,
  roadName,
  speedLimitKmh,
  type = 'fixed',
  dimmed = false,
  onPress,
  onCalloutPress,
}: CameraMarkerProps) {
  const { scheme } = useTheme();
  const press = useCallback(() => onPress?.(id), [onPress, id]);
  const calloutPress = useCallback(() => onCalloutPress?.(id), [onCalloutPress, id]);
  const label = TYPE_LABEL[type];
  // Bumps carry no limit (0), so the limit is only shown when there is one.
  const details = [roadName, speedLimitKmh > 0 ? `${speedLimitKmh} km/h` : null].filter(Boolean).join(' · ');
  const handlers = {
    onPress: onPress === undefined ? undefined : press,
    onCalloutPress: onCalloutPress === undefined ? undefined : calloutPress,
  };
  if (!usesImageMarkers()) {
    return (
      <Marker
        identifier={id}
        coordinate={{ latitude: lat, longitude: lng }}
        anchor={CENTRE}
        title={label}
        description={details}
        {...handlers}
      >
        <MarkerCanvas icon={fixedPointIcon[type]} dimmed={dimmed} accessibilityLabel={`${label}, ${details}`} />
      </Marker>
    );
  }
  return (
    <Marker
      identifier={id}
      coordinate={{ latitude: lat, longitude: lng }}
      image={bubbleImage(fixedPointIcon[type], scheme)}
      anchor={CENTRE}
      opacity={dimmed ? DIMMED_OPACITY : 1}
      tracksViewChanges={false}
      title={label}
      description={details}
      accessibilityLabel={`${label}, ${details}`}
      {...handlers}
    />
  );
});
