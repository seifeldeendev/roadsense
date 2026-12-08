import type { HazardType, Settings } from '../entities';

const HOUR_MS = 3_600_000;

export const DEFAULT_SETTINGS: Settings = {
  alertDistanceM: 300,
  enabledTypes: ['camera', 'police', 'bump', 'accident', 'pothole', 'checkpoint', 'flooding'],
  voiceEnabled: true,
  soundEnabled: true,
  units: 'kmh',
  amberThresholdPct: 90,
  soundMode: 'all',
  mapType: 'standard',
  showTraffic: false,
  northUp: false,
  showRoadName: true,
  speedAlarmKmh: null,
  hiddenOnMap: [],
  showLimitSign: true,
  showSpeedometer: true,
  showAlertsAhead: true,
};

// Where the maps open before the phone's first GPS fix: central Cairo.
export const DEFAULT_MAP_CENTER = { lat: 30.0444, lng: 31.2357 } as const;

export const SPEED_ALARM_OPTIONS = [80, 100, 120] as const;

export const ALERT_DISTANCE_OPTIONS = [200, 300, 500, 800] as const;
export const AMBER_OPTIONS = [85, 90, 95] as const;

export const HAZARD_TTL_MS: Record<HazardType, number> = {
  accident: 2 * HOUR_MS,
  checkpoint: 4 * HOUR_MS,
  flooding: 24 * HOUR_MS,
  pothole: 7 * 24 * HOUR_MS,
};
