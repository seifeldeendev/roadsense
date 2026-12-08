import { useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import { AppButton, AppText, FormErrorNote, TextField } from '@/views/components/ui';
import { AuthBrand, AuthLink } from '../../components/auth/AuthBrand';
import { AuthFormCard } from '../../components/auth/AuthFormCard';
import { EmailDomainBar } from '../../components/auth/EmailDomainBar';

import { SocialAuthButtons } from '../../components/auth/SocialAuthButtons';
import { AuthScreenShell } from '../../components/auth/AuthScreenShell';
import { useSocialAuthViewModel } from '@/viewmodels/auth/useSocialAuthViewModel';
import { useSignInViewModel, type SignInParams } from '@/viewmodels/auth/useSignInViewModel';

export default function SignInScreen() {
  const params = useLocalSearchParams<SignInParams>();
  const vm = useSignInViewModel(params);
  const social = useSocialAuthViewModel();
  const router = useRouter();
  const passwordRef = useRef<TextInputInstance | null>(null);

  return (
    <AuthScreenShell accessory={<EmailDomainBar suggestions={vm.emailSuggestions} />}>
      <AuthBrand />
      <View className="gap-xs">
        <AppText variant="displayXl">Welcome back</AppText>
        <AppText variant="bodyMd" color="body">
          Sign in to report hazards and keep your trips.
        </AppText>
      </View>

      <AuthFormCard>
        {vm.notice !== null && (
          <View className="rounded-md bg-canvas-soft p-md" accessibilityLiveRegion="polite">
            <AppText variant="bodySmStrong">{vm.notice}</AppText>
          </View>
        )}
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
          returnKeyType="next"
          onSubmitEditing={() => {
            passwordRef.current?.focus();
          }}
        />
        <TextField
          label="Password"
          value={vm.password}
          onChangeText={vm.setPassword}
          error={vm.errorFor('password')}
          placeholder="Your password"
          secureToggle
          autoComplete="password"
          textContentType="password"
          returnKeyType="done"
          ref={passwordRef}
          onSubmitEditing={vm.submit}
        />
        {vm.formError !== null && <FormErrorNote message={vm.formError} />}
        <AppButton
          title="Sign in"
          onPress={vm.submit}
          loading={vm.submitting}
          disabled={vm.submitting}
          accessibilityLabel="Sign in"
        />
        <SocialAuthButtons
          pendingProvider={social.pendingProvider}
          error={social.error}
          onContinue={social.continueWith}
        />
      </AuthFormCard>

      <AuthLink
        prompt="New to RoadSense?"
        label="Create an account"
        onPress={() => {
          router.push('/sign-up');
        }}
      />
    </AuthScreenShell>
  );
}
