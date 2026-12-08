import type { LatLng, TripPoint } from '../../src/models/entities';
import type { LocationSource, LocationSources, Unsubscribe } from '../../src/models/repositories';

// Where the test phone is: Nasr City, by Salah Salem.
export const TEST_FIX: LatLng = { lat: 30.072, lng: 31.335 };

// Plays given readings one per interval, like a GPS would deliver them.
export class PlaybackLocationSource implements LocationSource {
  private timer: ReturnType<typeof setInterval> | null = null;
  private onPoint: ((p: TripPoint) => void) | null = null;
  private nextIndex = 0;

  constructor(
    private readonly points: readonly TripPoint[],
    private readonly intervalMs: number = 1000,
  ) {}

  getCurrent(): Promise<LatLng | null> {
    const first = this.points[0];
    return Promise.resolve(first === undefined ? null : { lat: first.lat, lng: first.lng });
  }

  watch(onPoint: (p: TripPoint) => void): Unsubscribe {
    this.stop();
    this.onPoint = onPoint;
    this.nextIndex = 0;
    this.timer = setInterval(this.tick, this.intervalMs);
    return () => {
      if (this.onPoint === onPoint) this.stop();
    };
  }

  private stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.onPoint = null;
  }

  private tick = (): void => {
    if (this.onPoint === null || this.nextIndex >= this.points.length) {
      this.stop();
      return;
    }
    this.onPoint(this.points[this.nextIndex]);
    this.nextIndex += 1;
  };
}

// A phone with location on, standing at `fix`; drives play `points` (none by default).
export function fakeLocation(fix: LatLng = TEST_FIX, points: readonly TripPoint[] = []): LocationSources {
  return {
    requestPermission: async () => true,
    currentPosition: async () => fix,
    device: () => new PlaybackLocationSource(points),
  };
}
