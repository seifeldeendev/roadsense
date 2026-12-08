import { memo } from 'react';
import { Marker } from 'react-native-maps';
import { useTheme } from '@/views/theme/useTheme';
import { SolidMarkerCanvas } from './MarkerCanvas';
import { CENTRE, usesImageMarkers } from './markerImage';
import { markerImages } from './markerImages';

type PinMarkerProps = {
  lat: number;
  lng: number;
  accessibilityLabel: string;
  onPress?: () => void;
};

// The chosen destination.
export const PinMarker = memo(function PinMarker({ lat, lng, accessibilityLabel, onPress }: PinMarkerProps) {
  const { scheme } = useTheme();
  if (!usesImageMarkers()) {
    return (
      <Marker coordinate={{ latitude: lat, longitude: lng }} anchor={CENTRE} onPress={onPress}>
        <SolidMarkerCanvas icon="flag-checkered" size={32} glyphSize={18} accessibilityLabel={accessibilityLabel} />
      </Marker>
    );
  }
  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lng }}
      image={markerImages['pin-flag-checkered'][scheme]}
      anchor={CENTRE}
      tracksViewChanges={false}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
    />
  );
});
