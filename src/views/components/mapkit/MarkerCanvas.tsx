import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { HazardIconName } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';

const BUBBLE_SIZE = 32;
const BUBBLE_BORDER = 1.5;
const GLYPH_SIZE = 18;
const DIMMED_OPACITY = 0.4;

type MarkerCanvasProps = {
  icon: HazardIconName;
  accessibilityLabel: string;
  dimmed?: boolean;
};

// The camera/hazard bubble drawn as views: the marker on iPhone (Apple Maps shows
// marker views directly) and on the web map. Android uses the bundled PNGs.
export function MarkerCanvas({ icon, accessibilityLabel, dimmed = false }: MarkerCanvasProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.circle,
        {
          backgroundColor: colors.canvas,
          borderColor: colors.ink,
          opacity: dimmed ? DIMMED_OPACITY : 1,
        },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={GLYPH_SIZE} color={colors.ink} />
    </View>
  );
}

type SolidMarkerCanvasProps = {
  icon: 'navigation' | 'flag-checkered';
  size: number;
  glyphSize: number;
  accessibilityLabel: string;
};

// The driver's puck and the destination pin as views (iPhone): a solid ink disc
// with a canvas-coloured glyph.
export function SolidMarkerCanvas({ icon, size, glyphSize, accessibilityLabel }: SolidMarkerCanvasProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[styles.solid, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.ink }]}
    >
      <MaterialCommunityIcons name={icon} size={glyphSize} color={colors.onPrimary} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
    borderWidth: BUBBLE_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  solid: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
