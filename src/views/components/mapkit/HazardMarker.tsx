import { memo, useCallback } from 'react';
import { Marker } from 'react-native-maps';
import type { HazardType } from '@/models/entities';
import { hazardMeta } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import { CENTRE, DIMMED_OPACITY, bubbleImage } from './markerImage';

type HazardMarkerProps = {
  id: string;
  lat: number;
  lng: number;
  kind: HazardType;
  dimmed?: boolean;
  // Called with the hazard's id, so callers can pass one stable function.
  onPress?: (id: string) => void;
  onCalloutPress?: (id: string) => void;
};

// A reported hazard, drawn from a bundled PNG like the camera markers.
export const HazardMarker = memo(function HazardMarker({
  id,
  lat,
  lng,
  kind,
  dimmed = false,
  onPress,
  onCalloutPress,
}: HazardMarkerProps) {
  const { scheme } = useTheme();
  const press = useCallback(() => onPress?.(id), [onPress, id]);
  const calloutPress = useCallback(() => onCalloutPress?.(id), [onCalloutPress, id]);
  const { label, icon } = hazardMeta[kind];
  return (
    <Marker
      identifier={id}
      coordinate={{ latitude: lat, longitude: lng }}
      image={bubbleImage(icon, scheme)}
      anchor={CENTRE}
      opacity={dimmed ? DIMMED_OPACITY : 1}
      tracksViewChanges={false}
      title={label}
      accessibilityLabel={label}
      onPress={onPress === undefined ? undefined : press}
      onCalloutPress={onCalloutPress === undefined ? undefined : calloutPress}
    />
  );
});
