import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View } from 'react-native';
import { ToggleRow } from '@/views/components/ui';
import type { AlertTarget } from '@/models/entities';
import { hazardMeta, type HazardIconName } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';

const TYPE_ROWS: { type: AlertTarget; label: string }[] = [
  { type: 'camera', label: 'Speed cameras' },
  { type: 'police', label: 'Police' },
  { type: 'bump', label: 'Speed bumps' },
  { type: 'accident', label: 'Accidents' },
  { type: 'pothole', label: 'Potholes' },
  { type: 'checkpoint', label: 'Checkpoints' },
  { type: 'flooding', label: 'Flooding' },
];

type AlertTypeListProps = {
  enabledTypes: AlertTarget[];
  onToggle: (type: AlertTarget) => void;
};

export function AlertTypeList({ enabledTypes, onToggle }: AlertTypeListProps) {
  const { colors } = useTheme();
  return (
    <View>
      {TYPE_ROWS.map(({ type, label }) => (
        <ToggleRow
          key={type}
          label={label}
          value={enabledTypes.includes(type)}
          icon={
            <MaterialCommunityIcons
              name={hazardMeta[type].icon as HazardIconName}
              size={20}
              color={colors.ink}
            />
          }
          onValueChange={() => onToggle(type)}
        />
      ))}
    </View>
  );
}
