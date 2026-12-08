import { Marker } from 'react-native-maps';
import type { HazardType } from '@/models/entities';
import { hazardMeta } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import { MarkerCanvas, useTracksViewChanges } from './MarkerCanvas';

type HazardMarkerProps = {
  lat: number;
  lng: number;
  kind: HazardType;
  dimmed?: boolean;
  onPress?: () => void;
  onCalloutPress?: () => void;
};

export function HazardMarker({ lat, lng, kind, dimmed = false, onPress, onCalloutPress }: HazardMarkerProps) {
  const { scheme } = useTheme();
  const tracksViewChanges = useTracksViewChanges(`${scheme}-${dimmed}`);
  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lng }}
      title={hazardMeta[kind].label}
      tracksViewChanges={tracksViewChanges}
      onPress={onPress}
      onCalloutPress={onCalloutPress}
    >
      <MarkerCanvas
        icon={hazardMeta[kind].icon}
        dimmed={dimmed}
        accessibilityLabel={hazardMeta[kind].label}
      />
    </Marker>
  );
}
