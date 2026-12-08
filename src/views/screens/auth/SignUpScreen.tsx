import { useRef } from 'react';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import { AppButton, AppText, ChoiceField, FormErrorNote, TextField, UsernameField } from '@/views/components/ui';
import { AuthBrand, AuthLink } from '../../components/auth/AuthBrand';
import { AuthFormCard } from '../../components/auth/AuthFormCard';
import { EmailDomainBar } from '../../components/auth/EmailDomainBar';

import { SocialAuthButtons } from '../../components/auth/SocialAuthButtons';
import { AuthScreenShell } from '../../components/auth/AuthScreenShell';
import { useSocialAuthViewModel } from '@/viewmodels/auth/useSocialAuthViewModel';
import { useSignUpViewModel } from '@/viewmodels/auth/useSignUpViewModel';

const GENDER_OPTIONS = [
  { label: 'Male', value: 'male' },
  { label: 'Female', value: 'female' },
] as const;

export default function SignUpScreen() {
  const vm = useSignUpViewModel();
  const social = useSocialAuthViewModel();
  const router = useRouter();
  const lastNameRef = useRef<TextInputInstance | null>(null);
  const usernameRef = useRef<TextInputInstance | null>(null);
  const emailRef = useRef<TextInputInstance | null>(null);
  const passwordRef = useRef<TextInputInstance | null>(null);
  const confirmRef = useRef<TextInputInstance | null>(null);

  return (
    <AuthScreenShell accessory={<EmailDomainBar suggestions={vm.emailSuggestions} />}>
      <AuthBrand />
      <View className="gap-xs">
        <AppText variant="displayXl">Create your account</AppText>
        <AppText variant="bodyMd" color="body">
          Sign up to report hazards and keep your trips.
        </AppText>
      </View>

      <AuthFormCard>
        <TextField
          label="First name"
          value={vm.firstName}
          onChangeText={vm.setFirstName}
          error={vm.errorFor('firstName')}
          placeholder="Your first name"
          autoComplete="name-given"
          textContentType="givenName"
          returnKeyType="next"
          onSubmitEditing={() => {
            lastNameRef.current?.focus();
          }}
        />
        <TextField
          ref={lastNameRef}
          label="Last name"
          value={vm.lastName}
          onChangeText={vm.setLastName}
          error={vm.errorFor('lastName')}
          placeholder="Your last name"
          autoComplete="name-family"
          textContentType="familyName"
          returnKeyType="next"
          onSubmitEditing={() => {
            usernameRef.current?.focus();
          }}
        />
        <UsernameField
          value={vm.username}
          onChangeText={vm.setUsername}
          error={vm.errorFor('username')}
          status={vm.usernameAvailability.status}
          statusMessage={vm.usernameAvailability.message}
          suggestions={vm.usernameAvailability.suggestions}
          onChooseSuggestion={vm.setUsername}
          ref={usernameRef}
          onSubmitEditing={() => {
            emailRef.current?.focus();
          }}
        />
        <ChoiceField
          label="Gender"
          options={GENDER_OPTIONS}
          value={vm.gender}
          onChange={vm.setGender}
          error={vm.errorFor('gender')}
        />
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
          ref={emailRef}
          onSubmitEditing={() => {
            passwordRef.current?.focus();
          }}
        />
        <TextField
          label="Password"
          value={vm.password}
          onChangeText={vm.setPassword}
          error={vm.errorFor('password')}
          placeholder="At least 8 characters"
          secureToggle
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          ref={passwordRef}
          onSubmitEditing={() => {
            confirmRef.current?.focus();
          }}
        />
        <TextField
          label="Confirm password"
          value={vm.confirmPassword}
          onChangeText={vm.setConfirmPassword}
          error={vm.errorFor('confirmPassword')}
          placeholder="Repeat your password"
          secureToggle
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          ref={confirmRef}
          onSubmitEditing={vm.submit}
        />
        {vm.formError !== null && <FormErrorNote message={vm.formError} />}
        <AppButton
          title="Create account"
          onPress={vm.submit}
          loading={vm.submitting}
          disabled={vm.submitting}
          accessibilityLabel="Create account"
        />
        <SocialAuthButtons
          pendingProvider={social.pendingProvider}
          error={social.error}
          onContinue={social.continueWith}
        />
      </AuthFormCard>

      <AuthLink
        prompt="Already have an account?"
        label="Sign in"
        onPress={() => {
          router.push('/sign-in');
        }}
      />
      <AppText variant="caption" color="mute" className="text-center">
        By continuing you agree to drive safely and follow local traffic law.
      </AppText>
    </AuthScreenShell>
  );
}
