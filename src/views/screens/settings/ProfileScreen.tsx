import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  AppButton,
  AppText,
  Avatar,
  BottomSheet,
  FormErrorNote,
  KeyboardSuggestionBar,
  Screen,
  SectionHeader,
  TextField,
} from '@/views/components/ui';
import type { HazardIconName } from '@/views/theme/tokens';
import { useTheme } from '@/views/theme/useTheme';
import { useProfileViewModel } from '@/viewmodels/settings/useProfileViewModel';

const AVATAR_SIZE = 112;

// Personal info: photo, name, email and phone, saved together. Username and
// gender are shown read-only: they are permanent after sign-up.
export default function ProfileScreen() {
  const vm = useProfileViewModel();
  const { colors } = useTheme();
  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll>
        <View className="gap-xxxl pb-xl pt-lg">
          <View className="items-center gap-md">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              onPress={vm.openPhotoSheet}
              className="active:opacity-70"
            >
              <Avatar initials={vm.initials} uri={vm.avatarUri} size={AVATAR_SIZE} />
              <View className="absolute bottom-0 right-0 h-touch w-touch items-center justify-center rounded-full border-2 border-canvas bg-primary">
                <MaterialCommunityIcons name="camera-outline" size={20} color={colors.onPrimary} />
              </View>
            </Pressable>
            <AppText variant="displaySm" numberOfLines={1}>
              {vm.headerName}
            </AppText>
            <AppButton title="Change photo" variant="subtle" onPress={vm.openPhotoSheet} accessibilityLabel="Change photo" />
          </View>

          <View className="gap-lg">
            <SectionHeader title="Personal info" />
            <TextField
              label="First name"
              value={vm.firstName}
              onChangeText={vm.setFirstName}
              error={vm.errorFor('firstName')}
              placeholder="Your first name"
              autoComplete="name-given"
              textContentType="givenName"
            />
            <TextField
              label="Last name"
              value={vm.lastName}
              onChangeText={vm.setLastName}
              error={vm.errorFor('lastName')}
              placeholder="Your last name"
              autoComplete="name-family"
              textContentType="familyName"
            />
            <ReadOnlyField icon="at" label="Username" value={vm.usernameLabel} />
            <ReadOnlyField icon="account-outline" label="Gender" value={vm.genderLabel} />
            <AppText variant="bodySm" color="body">
              Username and gender are chosen at sign-up and can’t be changed.
            </AppText>
            <TextField
              label="Email"
              value={vm.email}
              onChangeText={vm.setEmail}
              error={vm.errorFor('email')}
              placeholder="you@example.com"
              autoComplete="email"
              textContentType="emailAddress"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              onFocus={vm.emailSuggestions.onFocus}
              onBlur={vm.emailSuggestions.onBlur}
            />
            <TextField
              label="Phone (optional)"
              value={vm.phone}
              onChangeText={vm.setPhone}
              error={vm.errorFor('phone')}
              placeholder="+20 100 000 0000"
              autoComplete="tel"
              textContentType="telephoneNumber"
              keyboardType="phone-pad"
            />
          </View>

          {vm.formError !== null ? <FormErrorNote message={vm.formError} /> : null}
          {vm.notice !== null ? (
            <View className="rounded-md bg-canvas-soft p-md" accessibilityLiveRegion="polite">
              <AppText variant="bodySmStrong">{vm.notice}</AppText>
            </View>
          ) : null}
          <AppButton
            title="Save changes"
            variant="large"
            onPress={vm.save}
            loading={vm.saving}
            disabled={!vm.hasChanges || vm.saving}
            accessibilityLabel="Save changes"
          />
        </View>
      </Screen>

      <BottomSheet visible={vm.photoSheetOpen} title="Profile photo" onClose={vm.closePhotoSheet}>
        <View>
          <PhotoOption icon="camera-outline" label="Take photo" onPress={() => vm.choosePhoto('camera')} />
          <PhotoOption icon="image-outline" label="Choose from library" onPress={() => vm.choosePhoto('library')} />
          {vm.avatarUri !== undefined ? (
            <PhotoOption icon="trash-can-outline" label="Remove photo" onPress={vm.removePhoto} />
          ) : null}
        </View>
      </BottomSheet>
      <KeyboardSuggestionBar
        suggestions={vm.emailSuggestions.domains}
        onChoose={vm.emailSuggestions.choose}
        accessibilityLabelFor={(domain) => `Complete email with ${domain}`}
      />
    </KeyboardAvoidingView>
  );
}

// A detail the driver can see but not change, with a lock to say so.
function ReadOnlyField({ icon, label, value }: { icon: HazardIconName; label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View className="gap-sm" accessible accessibilityLabel={`${label}, ${value}, cannot be changed`}>
      <AppText variant="bodySmStrong">{label}</AppText>
      <View className="min-h-touch-lg flex-row items-center gap-sm rounded-md bg-canvas-soft px-md">
        <MaterialCommunityIcons name={icon} size={20} color={colors.mute} />
        <AppText variant="bodyMd" color="body" className="flex-1">
          {value}
        </AppText>
        <MaterialCommunityIcons name="lock-outline" size={18} color={colors.mute} />
      </View>
    </View>
  );
}

function PhotoOption({ icon, label, onPress }: { icon: HazardIconName; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="min-h-touch-lg flex-row items-center gap-md py-md active:opacity-70"
    >
      <MaterialCommunityIcons name={icon} size={24} color={colors.ink} />
      <AppText variant="bodyLg">{label}</AppText>
    </Pressable>
  );
}
