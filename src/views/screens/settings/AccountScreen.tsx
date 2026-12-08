import { View } from 'react-native';
import { AppButton, Screen } from '@/views/components/ui';
import { AccountHeader, QuickTile, SettingsRow } from '../../components/settings/AccountParts';
import { useAccountViewModel } from '@/viewmodels/settings/useAccountViewModel';

// Account tab: name and avatar, shortcut tiles, a promo band, then settings rows.
export default function AccountScreen() {
  const vm = useAccountViewModel();
  return (
    <Screen scroll>
      <View className="gap-xxxl pb-xl pt-lg">
        <AccountHeader
          name={vm.name}
          usernameLabel={vm.usernameLabel}
          email={vm.email}
          initials={vm.initials}
          avatarUri={vm.avatarUri}
          onPress={() => vm.open('/settings/profile')}
        />

        <View className="flex-row gap-md">
          <QuickTile icon="bell-outline" label="Alerts" onPress={() => vm.open('/settings/alerts')} />
          <QuickTile icon="layers-outline" label="Map layers" onPress={() => vm.open('/settings/map')} />
          <QuickTile icon="history" label="Activity" onPress={() => vm.open('/trips')} />
        </View>

        <View>
          <SettingsRow icon="account-outline" label="Personal info" onPress={() => vm.open('/settings/profile')} />
          <SettingsRow icon="bell-ring-outline" label="Alerts" onPress={() => vm.open('/settings/alerts')} />
          <SettingsRow icon="map-outline" label="Map & layers" onPress={() => vm.open('/settings/map')} />
          <SettingsRow icon="volume-high" label="Sound & voice" onPress={() => vm.open('/settings/sound')} />
          <SettingsRow icon="cellphone-screenshot" label="Drive screen" onPress={() => vm.open('/settings/drive-screen')} />
          <SettingsRow icon="theme-light-dark" label="Appearance" onPress={() => vm.open('/settings/appearance')} />
        </View>

        <AppButton
          title={vm.signingOut ? 'Signing out…' : 'Sign out'}
          variant="subtle"
          onPress={vm.signOut}
          disabled={vm.signingOut}
          accessibilityLabel="Sign out"
        />
      </View>
    </Screen>
  );
}
