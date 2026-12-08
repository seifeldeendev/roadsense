// The bundled radar database must put cameras on the map wherever a Cairo driver
// opens it, within the radii the two map screens draw: the idle Drive map with no
// route (DRIVING_MAP_RADIUS_M) and the Live map (LIVE_MAP_RADIUS_M). An empty map
// is then never a matter of a too-tight distance filter.
import { expect, test } from '@jest/globals';
import type { LatLng } from '@/models/entities';
import { RadarCameraRepository } from '@/models/repositories/radars';
import { boundsAround } from '@/models/logic/geo/bounds';
import { nearestPoints } from '@/models/logic/drive/fixedPoints';
import { DRIVING_MAP_RADIUS_M, LIVE_MAP_RADIUS_M } from '@/models/logic/cameras/cameraRadii';
import { DEFAULT_MAP_CENTER } from '@/models/utils/constants';

const PLACES: [string, LatLng][] = [
  ['the default centre (Downtown Cairo)', DEFAULT_MAP_CENTER],
  ['El Shorouk', { lat: 30.1286, lng: 31.6097 }],
  ['New Cairo', { lat: 30.0074, lng: 31.4913 }],
  ['Nasr City', { lat: 30.056, lng: 31.33 }],
];

test.each(PLACES)('%s has radars within both map radii', async (_name, at) => {
  const repository = new RadarCameraRepository();
  const around = await repository.getInBounds(boundsAround([at], LIVE_MAP_RADIUS_M));
  expect(nearestPoints(around, at, Infinity, DRIVING_MAP_RADIUS_M).length).toBeGreaterThanOrEqual(10);
  expect(nearestPoints(around, at, Infinity, LIVE_MAP_RADIUS_M).length).toBeGreaterThanOrEqual(100);
});
