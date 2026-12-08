import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { HazardIconName } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import type { OnboardingSlideId } from '@/viewmodels/onboarding/useOnboardingViewModel';

// The two glyphs drawn for each onboarding slide.
const SLIDE_ICONS: Record<OnboardingSlideId, [HazardIconName, HazardIconName]> = {
  'alerts-ahead': ['speedometer', 'cctv'],
  'report-once': ['gesture-tap', 'alert-octagon-outline'],
  'recorded-trips': ['map-marker-path', 'chart-bar'],
};

type OnboardingIllustrationProps = {
  slideId: OnboardingSlideId;
  style?: StyleProp<ViewStyle>;
};

export function OnboardingIllustration({ slideId, style }: OnboardingIllustrationProps) {
  const { colors } = useTheme();
  const [primary, secondary] = SLIDE_ICONS[slideId];

  return (
    <View className="aspect-[4/3] items-center justify-center rounded-xl bg-canvas-soft" style={style}>
      <View className="flex-row items-center gap-xl">
        <View className="h-[108px] w-[108px] items-center justify-center rounded-full bg-canvas">
          <MaterialCommunityIcons name={primary} size={44} color={colors.ink} />
        </View>
        <View className="mt-xxl h-[88px] w-[88px] items-center justify-center rounded-full bg-canvas">
          <MaterialCommunityIcons name={secondary} size={36} color={colors.ink} />
        </View>
      </View>
    </View>
  );
}
