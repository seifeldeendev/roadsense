import type { AlertEvent, Trip, TripPoint } from '../../entities';
import { haversineDistanceM } from '../drive/geo';

// A drive needs at least this many readings to be worth keeping as a trip.
export const MIN_TRIP_POINTS = 2;

export type DriveRecording = {
  points: readonly TripPoint[];
  alerts: readonly AlertEvent[];
  // When the drive started and stopped (ms since epoch).
  startedAt: number;
  endedAt: number;
};

// A finished drive as a Trip, with the same totals the trip screens show for
// any trip: distance along the readings, the top and average speed, and how
// many readings were over a known limit. Null when the drive was too short.
export function buildTripFromDrive(recording: DriveRecording): Trip | null {
  const { points, alerts } = recording;
  if (points.length < MIN_TRIP_POINTS) return null;

  let distanceM = 0;
  let maxSpeedKmh = 0;
  let speedSum = 0;
  let overLimitCount = 0;
  points.forEach((point, index) => {
    if (index > 0) distanceM += haversineDistanceM(points[index - 1], point);
    maxSpeedKmh = Math.max(maxSpeedKmh, point.speedKmh);
    speedSum += point.speedKmh;
    if (point.limitKmh > 0 && point.speedKmh > point.limitKmh) overLimitCount += 1;
  });

  const startedAt = Math.min(recording.startedAt, points[0].ts);
  const endedAt = Math.max(recording.endedAt, points[points.length - 1].ts, startedAt);
  return {
    // A local id until the trip is saved; the server assigns the real one.
    id: `local-${startedAt}`,
    startedAt,
    endedAt,
    distanceM: Math.round(distanceM),
    durationS: Math.round((endedAt - startedAt) / 1000),
    maxSpeedKmh: Math.round(maxSpeedKmh),
    avgSpeedKmh: Math.round(speedSum / points.length),
    overLimitCount,
    points: [...points],
    alerts: [...alerts],
  };
}
