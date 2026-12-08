import { memo, useMemo } from 'react';
import { Polyline } from 'react-native-maps';
import type { LatLng as NativeLatLng } from 'react-native-maps';
import type { LatLng, SpeedStatus } from '@/models/entities';
import { useTheme } from '@/views/theme/useTheme';

const LINE_WIDTH = 5;

export type RouteSegment = {
  status: SpeedStatus;
  points: LatLng[];
};

type SegmentedRouteLineProps = {
  segments: readonly RouteSegment[];
};

// One polyline per speed-status run; the status colour is the only non-grayscale
// element on the line. Coordinates are converted once per segments list, so a
// re-render does not hand the native lines new arrays (which redraws them).
export const SegmentedRouteLine = memo(function SegmentedRouteLine({ segments }: SegmentedRouteLineProps) {
  const { colors } = useTheme();
  const lines = useMemo(
    () =>
      segments
        .map((segment, index) => ({
          key: `${segment.status}-${index}`,
          status: segment.status,
          coordinates: segment.points.map((point): NativeLatLng => ({ latitude: point.lat, longitude: point.lng })),
        }))
        .filter((line) => line.coordinates.length >= 2),
    [segments],
  );
  return (
    <>
      {lines.map((line) => (
        <Polyline
          key={line.key}
          coordinates={line.coordinates}
          strokeWidth={LINE_WIDTH}
          strokeColor={colors.status[line.status]}
          lineCap="round"
          lineJoin="round"
        />
      ))}
    </>
  );
});
