import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '@/views/theme/useTheme';
import { AppText } from './AppText';
import { SegmentedControl } from './SegmentedControl';

type ChoiceFieldProps<T extends string> = {
  label: string;
  options: readonly { label: string; value: T }[];
  // null: nothing chosen yet (no segment selected).
  value: T | null;
  onChange: (value: T) => void;
  error?: string | undefined;
};

// A required pick-one field (e.g. Male / Female) with a label and an error line.
export function ChoiceField<T extends string>({ label, options, value, onChange, error }: ChoiceFieldProps<T>) {
  const { colors } = useTheme();
  return (
    <View className="gap-sm" accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="bodySmStrong">{label}</AppText>
      <SegmentedControl<T | null> options={options} value={value} onChange={(next) => next !== null && onChange(next)} />
      {error !== undefined && error.length > 0 && (
        <View className="flex-row items-center gap-xs px-xs">
          <MaterialCommunityIcons name="alert-circle-outline" size={16} color={colors.ink} />
          <AppText variant="bodySm">{error}</AppText>
        </View>
      )}
    </View>
  );
}
