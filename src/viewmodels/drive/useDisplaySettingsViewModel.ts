import { useStores } from '@/models/di/DependenciesProvider';
import { SPEED_ALARM_OPTIONS } from '@/models/utils/constants';

// 0 stands for "off" so the segmented control can hold a plain number.
export type SpeedAlarmChoice = 0 | 80 | 100 | 120;

const SPEED_ALARM_CHOICES: readonly { label: string; value: SpeedAlarmChoice }[] = [
  { label: 'Off', value: 0 },
  ...SPEED_ALARM_OPTIONS.map((kmh) => ({ label: `${kmh}`, value: kmh })),
];

export type DisplaySettingsViewModel = {
  speedAlarmOptions: readonly { label: string; value: SpeedAlarmChoice }[];
  speedAlarm: SpeedAlarmChoice;
  setSpeedAlarm: (choice: SpeedAlarmChoice) => void;
};

export function useDisplaySettingsViewModel(): DisplaySettingsViewModel {
  const { useSettingsStore } = useStores();
  const speedAlarmKmh = useSettingsStore((s) => s.speedAlarmKmh);
  const setSpeedAlarm = useSettingsStore((s) => s.setSpeedAlarm);
  return {
    speedAlarmOptions: SPEED_ALARM_CHOICES,
    speedAlarm: (speedAlarmKmh ?? 0) as SpeedAlarmChoice,
    setSpeedAlarm: (choice) => setSpeedAlarm(choice === 0 ? null : choice),
  };
}
