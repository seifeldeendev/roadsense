import { memo, useCallback } from 'react';
import { Marker } from 'react-native-maps';
import type { HazardType } from '@/models/entities';
import { hazardMeta } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import { MarkerCanvas } from './MarkerCanvas';
import { CENTRE, DIMMED_OPACITY, bubbleImage, usesImageMarkers } from './markerImage';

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

// A reported hazard: a bundled PNG on Android, the bubble view on iPhone.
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
  const handlers = {
    onPress: onPress === undefined ? undefined : press,
    onCalloutPress: onCalloutPress === undefined ? undefined : calloutPress,
  };
  if (!usesImageMarkers()) {
    return (
      <Marker identifier={id} coordinate={{ latitude: lat, longitude: lng }} anchor={CENTRE} title={label} {...handlers}>
        <MarkerCanvas icon={icon} dimmed={dimmed} accessibilityLabel={label} />
      </Marker>
    );
  }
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
      {...handlers}
    />
  );
});
