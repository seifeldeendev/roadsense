import { View } from 'react-native';
import { AppText, SectionHeader, SegmentedControl } from '@/views/components/ui';
import type { DisplaySettingsViewModel } from '@/viewmodels/drive/useDisplaySettingsViewModel';

// Personal over-speed warning, independent of the road limit.
export function SpeedAlarmSection({ vm }: { vm: DisplaySettingsViewModel }) {
  return (
    <View className="gap-sm">
      <SectionHeader title="Speed alarm" />
      <SegmentedControl options={vm.speedAlarmOptions} value={vm.speedAlarm} onChange={vm.setSpeedAlarm} />
      <AppText variant="bodySm" color="body">
        {vm.speedAlarm === 0
          ? 'Warns you above a speed you choose, whatever the road limit'
          : `You'll be warned once each time you go above ${vm.speedAlarm} km/h`}
      </AppText>
    </View>
  );
}
