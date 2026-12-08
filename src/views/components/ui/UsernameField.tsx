import type { Ref } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '@/views/theme/useTheme';
import { AppText } from './AppText';
import { TextField } from './TextField';

export type UsernameFieldStatus = 'idle' | 'invalid' | 'checking' | 'available' | 'taken' | 'unknown';

type UsernameFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  // The form's own error (shown after a submit attempt).
  error?: string | undefined;
  status: UsernameFieldStatus;
  // The live status line ("Username is available", "That username is taken"…).
  statusMessage: string | null;
  suggestions: readonly string[];
  onChooseSuggestion: (suggestion: string) => void;
  returnKeyType?: 'next' | 'done';
  onSubmitEditing?: () => void;
  ref?: Ref<TextInputInstance>;
};

const STATUS_ICON: Partial<Record<UsernameFieldStatus, 'check-circle-outline' | 'close-circle-outline' | 'progress-clock' | 'alert-circle-outline'>> = {
  available: 'check-circle-outline',
  taken: 'close-circle-outline',
  checking: 'progress-clock',
  invalid: 'alert-circle-outline',
  unknown: 'alert-circle-outline',
};

// Username input with a live availability line and, when the name is taken,
// tappable suggestions (like Google's sign-up).
export function UsernameField({
  value,
  onChangeText,
  error,
  status,
  statusMessage,
  suggestions,
  onChooseSuggestion,
  returnKeyType = 'next',
  onSubmitEditing,
  ref,
}: UsernameFieldProps) {
  const { colors } = useTheme();
  // The submit error wins; otherwise the live status shows.
  const line = error ?? statusMessage;
  const icon = error !== undefined ? 'alert-circle-outline' : STATUS_ICON[status];
  return (
    <View className="gap-sm">
      <TextField
        label="Username"
        value={value}
        onChangeText={onChangeText}
        placeholder="e.g. nour.hassan"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username-new"
        textContentType="username"
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        ref={ref}
      />
      {line !== null && line !== undefined && (
        <View className="flex-row items-center gap-xs px-xs" accessibilityLiveRegion="polite">
          {icon !== undefined && <MaterialCommunityIcons name={icon} size={16} color={colors.ink} />}
          <AppText variant={status === 'available' && error === undefined ? 'bodySmStrong' : 'bodySm'}>{line}</AppText>
        </View>
      )}
      {suggestions.length > 0 && (
        <View className="gap-xs">
          <AppText variant="caption" color="mute">
            Available:
          </AppText>
          <View className="flex-row flex-wrap gap-sm">
            {suggestions.map((suggestion) => (
              <Pressable
                key={suggestion}
                accessibilityRole="button"
                accessibilityLabel={`Use username ${suggestion}`}
                onPress={() => onChooseSuggestion(suggestion)}
                className="min-h-touch items-center justify-center rounded-pill bg-canvas-soft px-md active:bg-surface-pressed"
              >
                <AppText variant="bodySmStrong">{suggestion}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
