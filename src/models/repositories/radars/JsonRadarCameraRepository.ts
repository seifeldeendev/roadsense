import type { Camera, GeoBounds } from '../../entities';
import type { CameraRepository } from '..';
import { isSpeedCamera } from '../../logic/drive/fixedPoints';
import { isInBounds } from '../../logic/geo/bounds';
import { parseRadarFeed, type RadarFeed } from './parseRadarFeed';

// Web has no seeded SQLite (it would need wasm and cross-origin isolation
// headers), so it bundles the export, parses it once and filters in memory.
const feed = require('../../../../assets/data/radars_eg.json') as RadarFeed;

export class JsonRadarCameraRepository implements CameraRepository {
  private cache: Camera[] | null = null;

  private all(): Camera[] {
    this.cache ??= parseRadarFeed(feed);
    return this.cache;
  }

  async getInBounds(bounds: GeoBounds): Promise<Camera[]> {
    return this.all().filter((camera) => isInBounds(camera, bounds));
  }

  async getByIds(ids: readonly string[]): Promise<Camera[]> {
    const wanted = new Set(ids);
    return this.all().filter((camera) => wanted.has(camera.id));
  }

  async getFirstSpeedCamera(): Promise<Camera | null> {
    return this.all().find(isSpeedCamera) ?? null;
  }
}
