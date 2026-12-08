import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, View, type KeyboardEvent } from 'react-native';
import { useTheme } from '@/views/theme/useTheme';
import { AppText } from './AppText';

// The on-screen keyboard's height (0 while it is hidden). iOS reports the
// change before the animation, Android only after it.
function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(showEvent, (event: KeyboardEvent) => setHeight(event.endCoordinates.height));
    const hidden = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return height;
}

type KeyboardSuggestionBarProps = {
  // Shown as "@<suggestion>" chips; the bar is hidden when empty.
  suggestions: readonly string[];
  onChoose: (suggestion: string) => void;
  accessibilityLabelFor: (suggestion: string) => string;
};

// A row of chips docked directly above the keyboard, on Android and iOS alike
// (no InputAccessoryView). Render it as the last child of a full-screen
// container; it positions itself from the keyboard's height and stays hidden
// while the keyboard is down.
export function KeyboardSuggestionBar({ suggestions, onChoose, accessibilityLabelFor }: KeyboardSuggestionBarProps) {
  const { colors } = useTheme();
  const keyboardHeight = useKeyboardHeight();
  if (suggestions.length === 0 || keyboardHeight === 0) return null;

  return (
    <View
      style={[styles.dock, { bottom: keyboardHeight, borderTopColor: colors.hairline }]}
      className="bg-canvas"
      accessibilityRole="toolbar"
    >
      <ScrollView
        horizontal
        // Taps reach the chips without first closing the keyboard.
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-sm px-md py-sm"
      >
        {suggestions.map((suggestion) => (
          <Pressable
            key={suggestion}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabelFor(suggestion)}
            onPress={() => onChoose(suggestion)}
            className="min-h-touch items-center justify-center rounded-pill bg-canvas-soft px-md active:bg-surface-pressed"
          >
            <AppText variant="bodySmStrong" numberOfLines={1}>
              @{suggestion}
            </AppText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
