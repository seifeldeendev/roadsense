import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AppText } from '@/views/components/ui';
import { useTheme } from '@/views/theme/useTheme';

type ValidationNoteProps = {
  message: string;
};

export function ValidationNote({ message }: ValidationNoteProps) {
  const { colors } = useTheme();
  return (
    <View className="mb-md flex-row items-center gap-sm rounded-md bg-canvas-soft p-md">
      <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.ink} />
      <AppText variant="bodySmStrong">{message}</AppText>
    </View>
  );
}
