import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { persistStorageFor } from './persistStorage';
import type { Dependencies } from '../di/dependencies';
import type { AlertTarget, MapType, Settings, SoundMode } from '../entities';
import { DEFAULT_SETTINGS } from '../utils/constants';

export interface SettingsState extends Settings {
  setAlertDistance(alertDistanceM: Settings['alertDistanceM']): void;
  toggleType(type: AlertTarget): void;
  setVoiceEnabled(voiceEnabled: boolean): void;
  setSoundEnabled(soundEnabled: boolean): void;
  setAmberThreshold(amberThresholdPct: Settings['amberThresholdPct']): void;
  setSoundMode(soundMode: SoundMode): void;
  setMapType(mapType: MapType): void;
  setShowTraffic(showTraffic: boolean): void;
  setNorthUp(northUp: boolean): void;
  setShowRoadName(showRoadName: boolean): void;
  setSpeedAlarm(speedAlarmKmh: number | null): void;
  // Generic setter for simple on/off preferences.
  update(patch: Partial<Settings>): void;
  toggleHiddenOnMap(target: AlertTarget): void;
  reset(): void;
}

export function createSettingsStore(deps: Pick<Dependencies, 'storage'>) {
  return create<SettingsState>()(
    persist(
      (set) => ({
        ...DEFAULT_SETTINGS,
        setAlertDistance: (alertDistanceM) => set({ alertDistanceM }),
        // At least one alert type stays on (the account's settings require it).
        toggleType: (type) =>
          set((state) => {
            if (!state.enabledTypes.includes(type)) return { enabledTypes: [...state.enabledTypes, type] };
            if (state.enabledTypes.length === 1) return {};
            return { enabledTypes: state.enabledTypes.filter((t) => t !== type) };
          }),
        setVoiceEnabled: (voiceEnabled) => set({ voiceEnabled }),
        setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
        setAmberThreshold: (amberThresholdPct) => set({ amberThresholdPct }),
        setSoundMode: (soundMode) => set({ soundMode }),
        setMapType: (mapType) => set({ mapType }),
        setShowTraffic: (showTraffic) => set({ showTraffic }),
        setNorthUp: (northUp) => set({ northUp }),
        setShowRoadName: (showRoadName) => set({ showRoadName }),
        setSpeedAlarm: (speedAlarmKmh) => set({ speedAlarmKmh }),
        update: (patch) => {
          // An empty alert-type list is ignored; the rest of the patch applies.
          const { enabledTypes, ...rest } = patch;
          set(enabledTypes !== undefined && enabledTypes.length === 0 ? rest : patch);
        },
        toggleHiddenOnMap: (target) =>
          set((state) => ({
            hiddenOnMap: state.hiddenOnMap.includes(target)
              ? state.hiddenOnMap.filter((t) => t !== target)
              : [...state.hiddenOnMap, target],
          })),
        reset: () => set({ ...DEFAULT_SETTINGS }),
      }),
      {
        name: 'roadsense.settings',
        storage: persistStorageFor(deps.storage),
        // v1 added the police and speed-bump alert switches; turn them on for saved settings.
        version: 1,
        migrate: (persisted, version) => {
          const state = persisted as Partial<Settings>;
          if (version < 1 && state.enabledTypes !== undefined) {
            const added: AlertTarget[] = ['police', 'bump'];
            state.enabledTypes = [...state.enabledTypes, ...added.filter((t) => !state.enabledTypes?.includes(t))];
          }
          return state as SettingsState;
        },
      },
    ),
  );
}
