import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View } from 'react-native';
import { Screen, SectionHeader, ToggleRow } from '@/views/components/ui';
import type { AlertTarget } from '@/models/entities';
import { hazardMeta } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import { useAppSettingsViewModel } from '@/viewmodels/settings/useAppSettingsViewModel';

const LAYERS: { target: AlertTarget; label: string }[] = [
  { target: 'camera', label: 'Speed cameras' },
  { target: 'police', label: 'Police' },
  { target: 'bump', label: 'Speed bumps' },
  { target: 'accident', label: 'Accidents' },
  { target: 'pothole', label: 'Potholes' },
  { target: 'checkpoint', label: 'Checkpoints' },
  { target: 'flooding', label: 'Flooding' },
];

export default function MapLayersScreen() {
  const vm = useAppSettingsViewModel();
  const { colors } = useTheme();
  return (
    <Screen scroll>
      <View className="gap-xxxl pb-xl pt-lg">
        <View className="gap-sm">
          <SectionHeader title="Map display" />
          <ToggleRow label="Satellite view" value={vm.satellite} onValueChange={vm.setSatellite} />
          <ToggleRow label="Show traffic" value={vm.showTraffic} onValueChange={vm.setShowTraffic} />
          <ToggleRow
            label="Keep north up"
            description="Otherwise the map turns with your direction of travel"
            value={vm.northUp}
            onValueChange={vm.setNorthUp}
          />
        </View>

        <View className="gap-sm">
          <SectionHeader title="Show on map" subtitle="Hidden items still alert you unless you turn them off in Alerts" />
          {LAYERS.map(({ target, label }) => (
            <ToggleRow
              key={target}
              label={label}
              value={vm.isShownOnMap(target)}
              onValueChange={() => vm.toggleShownOnMap(target)}
              icon={<MaterialCommunityIcons name={hazardMeta[target].icon} size={20} color={colors.ink} />}
            />
          ))}
        </View>
      </View>
    </Screen>
  );
}
