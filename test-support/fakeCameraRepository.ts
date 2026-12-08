import { jest } from '@jest/globals';
import type { Camera, GeoBounds } from '../src/models/entities';
import type { CameraRepository } from '../src/models/repositories';
import { isSpeedCamera } from '../src/models/logic/drive/fixedPoints';
import { isInBounds } from '../src/models/logic/geo/bounds';

// An in-memory camera repository answering every query over `cameras`; tests
// override single methods (e.g. a slow getInBounds) where they need to.
export function fakeCameraRepository(cameras: Camera[], overrides: Partial<CameraRepository> = {}): CameraRepository {
  return {
    getInBounds: jest.fn(async (bounds: GeoBounds) => cameras.filter((camera) => isInBounds(camera, bounds))),
    getByIds: jest.fn(async (ids: readonly string[]) => cameras.filter((camera) => ids.includes(camera.id))),
    getFirstSpeedCamera: jest.fn(async () => cameras.find(isSpeedCamera) ?? null),
    ...overrides,
  };
}
