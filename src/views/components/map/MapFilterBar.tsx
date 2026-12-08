import { ScrollView, View } from 'react-native';
import { Chip, GlassSurface } from '@/views/components/ui';
import { hazardMeta, rounded } from '@/views/theme/tokens';
import type { MapFilterChipVm, MapFilterKey } from '@/viewmodels/map/useLiveMapViewModel';

type MapFilterBarProps = {
  chips: MapFilterChipVm[];
  onToggle: (key: MapFilterKey) => void;
};

export function MapFilterBar({ chips, onToggle }: MapFilterBarProps) {
  return (
    <View pointerEvents="box-none" className="absolute left-lg right-lg top-md">
      <GlassSurface radius={rounded.xl}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-sm p-sm"
        >
          {chips.map((chip) => (
            <Chip
              key={chip.key}
              label={chip.label}
              icon={chip.key === 'all' ? undefined : hazardMeta[chip.key].icon}
              selected={chip.selected}
              onPress={() => onToggle(chip.key)}
            />
          ))}
        </ScrollView>
      </GlassSurface>
    </View>
  );
}
