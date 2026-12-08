import type { AlertTarget, MapType, Settings, SoundMode } from '../../entities';
import { ALERT_DISTANCE_OPTIONS, AMBER_OPTIONS, DEFAULT_SETTINGS } from '../../utils/constants';

// public.user_settings, column for column (see 20261208180000_profiles_and_settings.sql).
export type UserSettingsRow = {
  alert_distance_m: number;
  enabled_types: string[];
  voice_enabled: boolean;
  sound_enabled: boolean;
  units: string;
  amber_threshold_pct: number;
  sound_mode: string;
  map_type: string;
  show_traffic: boolean;
  north_up: boolean;
  show_road_name: boolean;
  speed_alarm_kmh: number | null;
  hidden_on_map: string[];
  show_limit_sign: boolean;
  show_speedometer: boolean;
  show_alerts_ahead: boolean;
};

export const USER_SETTINGS_COLUMNS =
  'alert_distance_m, enabled_types, voice_enabled, sound_enabled, units, amber_threshold_pct, sound_mode, ' +
  'map_type, show_traffic, north_up, show_road_name, speed_alarm_kmh, hidden_on_map, ' +
  'show_limit_sign, show_speedometer, show_alerts_ahead';

// The values the table's check constraints accept.
const ALERT_TARGETS: readonly AlertTarget[] = DEFAULT_SETTINGS.enabledTypes;
const SOUND_MODES: readonly SoundMode[] = ['all', 'cameras', 'vibrate', 'muted'];
const MAP_TYPES: readonly MapType[] = ['standard', 'satellite'];
const SPEED_ALARM_MIN_KMH = 20;
const SPEED_ALARM_MAX_KMH = 250;

function oneOf<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function targets(value: readonly unknown[] | null | undefined): AlertTarget[] {
  const seen = new Set<AlertTarget>();
  for (const item of value ?? []) {
    if (ALERT_TARGETS.includes(item as AlertTarget)) seen.add(item as AlertTarget);
  }
  return [...seen];
}

function speedAlarm(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= SPEED_ALARM_MIN_KMH && rounded <= SPEED_ALARM_MAX_KMH ? rounded : null;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

// A row from the server as app Settings; anything unexpected falls back to the default.
export function rowToSettings(row: Partial<UserSettingsRow>): Settings {
  const d = DEFAULT_SETTINGS;
  const enabled = targets(row.enabled_types);
  return {
    alertDistanceM: oneOf(ALERT_DISTANCE_OPTIONS, row.alert_distance_m, d.alertDistanceM),
    enabledTypes: enabled.length > 0 ? enabled : [...d.enabledTypes],
    voiceEnabled: bool(row.voice_enabled, d.voiceEnabled),
    soundEnabled: bool(row.sound_enabled, d.soundEnabled),
    units: 'kmh',
    amberThresholdPct: oneOf(AMBER_OPTIONS, row.amber_threshold_pct, d.amberThresholdPct),
    soundMode: oneOf(SOUND_MODES, row.sound_mode, d.soundMode),
    mapType: oneOf(MAP_TYPES, row.map_type, d.mapType),
    showTraffic: bool(row.show_traffic, d.showTraffic),
    northUp: bool(row.north_up, d.northUp),
    showRoadName: bool(row.show_road_name, d.showRoadName),
    speedAlarmKmh: speedAlarm(row.speed_alarm_kmh),
    hiddenOnMap: targets(row.hidden_on_map),
    showLimitSign: bool(row.show_limit_sign, d.showLimitSign),
    showSpeedometer: bool(row.show_speedometer, d.showSpeedometer),
    showAlertsAhead: bool(row.show_alerts_ahead, d.showAlertsAhead),
  };
}

// App Settings as a row every check constraint accepts: a value the table
// would reject is replaced by its default instead of failing the whole save.
export function settingsToRow(settings: Settings): UserSettingsRow {
  const d = DEFAULT_SETTINGS;
  const enabled = targets(settings.enabledTypes);
  return {
    alert_distance_m: oneOf(ALERT_DISTANCE_OPTIONS, settings.alertDistanceM, d.alertDistanceM),
    enabled_types: enabled.length > 0 ? enabled : [...d.enabledTypes],
    voice_enabled: settings.voiceEnabled,
    sound_enabled: settings.soundEnabled,
    units: 'kmh',
    amber_threshold_pct: oneOf(AMBER_OPTIONS, settings.amberThresholdPct, d.amberThresholdPct),
    sound_mode: oneOf(SOUND_MODES, settings.soundMode, d.soundMode),
    map_type: oneOf(MAP_TYPES, settings.mapType, d.mapType),
    show_traffic: settings.showTraffic,
    north_up: settings.northUp,
    show_road_name: settings.showRoadName,
    speed_alarm_kmh: speedAlarm(settings.speedAlarmKmh),
    hidden_on_map: targets(settings.hiddenOnMap),
    show_limit_sign: settings.showLimitSign,
    show_speedometer: settings.showSpeedometer,
    show_alerts_ahead: settings.showAlertsAhead,
  };
}
