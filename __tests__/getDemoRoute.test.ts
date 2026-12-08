import { expect, test } from '@jest/globals';
import { DEMO_ROUTE } from '@/models/repositories/location';
import { DEMO_TRIP } from '@/models/repositories/mock/trips';

test('the demo route follows the Salah Salem trip points', () => {
  expect(DEMO_ROUTE).toHaveLength(DEMO_TRIP.points.length);
  for (const point of DEMO_ROUTE) {
    expect(typeof point.lat).toBe('number');
    expect(typeof point.lng).toBe('number');
  }
});
