import { describe, expect, it } from '@jest/globals';
import type { LatLng } from '@/models/entities';
import { JsonRadarCameraRepository } from '@/models/repositories/radars/JsonRadarCameraRepository';
import { parseRadarFeed, type RadarFeed } from '@/models/repositories/radars/parseRadarFeed';
import { WORKING_SET_CONSUMER_RADII_M } from '@/models/logic/cameras/cameraRadii';
import { REFETCH_DISTANCE_M, WORKING_SET_RADIUS_M, WorkingSet } from '@/models/logic/cameras/workingSet';
import { haversineDistanceM } from '@/models/logic/drive/geo';
import { nearestSpeedLimit } from '@/models/logic/drive/nearestRoadName';

// The bug this guards: a screen's radius grows, the working set does not, and
// markers or alerts quietly disappear at the edge of the set.
describe('the camera working set covers every consumer', () => {
  it.each(Object.entries(WORKING_SET_CONSUMER_RADII_M))(
    '%s reads within the set even at the refetch distance from its centre',
    (_consumer, radiusM) => {
      expect(radiusM).toBeLessThanOrEqual(WORKING_SET_RADIUS_M - REFETCH_DISTANCE_M);
    },
  );

  // The position `distanceM` from `from` along a bearing (spherical earth, as haversine).
  const destination = (from: LatLng, distanceM: number, bearingDeg: number): LatLng => {
    const R = 6_371_000;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const angular = distanceM / R;
    const bearing = toRad(bearingDeg);
    const lat1 = toRad(from.lat);
    const lng1 = toRad(from.lng);
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
    const lng2 =
      lng1 + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
    return { lat: (lat2 * 180) / Math.PI, lng: (lng2 * 180) / Math.PI };
  };

  it('misses no camera on the real road database, with the car at the refetch distance in any direction', () => {
    const all = parseRadarFeed(require('../assets/data/radars_eg.json') as RadarFeed);
    const radii = Object.values(WORKING_SET_CONSUMER_RADII_M);
    const widest = Math.max(...radii);
    let checked = 0;
    let missing = 0;
    // Every 29th camera as the car's position, the set centred 2 km behind it in four directions.
    for (let i = 0; i < all.length; i += 29) {
      const car = all[i];
      for (const bearing of [0, 90, 180, 270]) {
        const centre = destination(car, REFETCH_DISTANCE_M * 0.999, bearing);
        const inSet = new Set(all.filter((camera) => haversineDistanceM(centre, camera) <= WORKING_SET_RADIUS_M));
        const nearCar = all.filter((camera) => haversineDistanceM(car, camera) <= widest);
        checked += nearCar.length;
        missing += nearCar.filter((camera) => !inSet.has(camera)).length;
      }
    }
    expect(checked).toBeGreaterThan(10_000);
    expect(missing).toBe(0);
  });
});

describe('the working set can only be read with a radius it was sized for (F11)', () => {
  const centre = { lat: 30, lng: 31 };
  const at = (km: number) => ({ lat: centre.lat + km / 111, lng: centre.lng });
  const camera = (id: string, km: number) => ({ ...at(km), id, heading: null, speedLimitKmh: 60, roadName: 'R', type: 'fixed' as const });
  const set = new WorkingSet(centre, [camera('near', 0.5), camera('mid', 1.5), camera('far', 9)]);

  it('a registered consumer gets only the cameras within its own registered radius', () => {
    expect(set.forConsumer('roadMatch', centre).map((c) => c.id)).toEqual(['near']);
    expect(set.forConsumer('activeAlerts', centre).map((c) => c.id)).toEqual(['near', 'mid']);
    expect(set.forConsumer('liveMap', centre).map((c) => c.id)).toEqual(['near', 'mid', 'far']);
  });

  it('an area reader gets null, not a partial list, outside what the set covers', () => {
    expect(set.inArea(centre, 10_000)).not.toBeNull();
    expect(set.inArea(at(3), 10_000)).toBeNull();
    expect(set.inArea(centre, 12_001)).toBeNull();
  });

  it('does not compile for an unregistered consumer or a direct read of the list', () => {
    // These lines are the test: tsc fails if either ever compiles.
    // @ts-expect-error an unregistered consumer has no radius the set was sized for
    expect(() => set.forConsumer('newScreen', centre)).toThrow();
    // @ts-expect-error the list is private: no reader can pick its own radius
    expect(set.cameras).toHaveLength(3);
  });
});
