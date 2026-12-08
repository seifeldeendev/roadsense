import { memo } from 'react';
import { Marker } from 'react-native-maps';
import { useTheme } from '@/views/theme/useTheme';
import { CENTRE } from './markerImage';
import { markerImages } from './markerImages';

type UserMarkerProps = {
  lat: number;
  lng: number;
  heading: number;
};

// The driver's position. The heading is the native marker rotation, so turning
// only rotates the bitmap.
export const UserMarker = memo(function UserMarker({ lat, lng, heading }: UserMarkerProps) {
  const { scheme } = useTheme();
  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lng }}
      image={markerImages['puck-navigation'][scheme]}
      anchor={CENTRE}
      flat
      rotation={heading}
      tracksViewChanges={false}
      accessibilityLabel="Your position"
      // Drawn above the camera and hazard markers.
      zIndex={1000}
    />
  );
});
