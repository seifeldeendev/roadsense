import { useCallback, useMemo, useState } from 'react';
import { router } from 'expo-router';
import type { Gender } from '@/models/entities';
import { USERNAME_TAKEN_ERROR } from '@/models/logic/auth/username';
import { useStores } from '@/models/di/DependenciesProvider';
import {
  validateSignUp,
  type FieldErrors,
  type SignUpFormField,
} from '@/models/logic/auth/validateAuthForm';
import { useEmailSuggestions, type EmailSuggestions } from '../shared/useEmailSuggestions';
import { useUsernameAvailability, type UsernameAvailability } from '../shared/useUsernameAvailability';

export type SignUpField = SignUpFormField;

export type SignUpViewModel = {
  firstName: string;
  lastName: string;
  username: string;
  gender: Gender | null;
  email: string;
  password: string;
  confirmPassword: string;
  setFirstName: (value: string) => void;
  setLastName: (value: string) => void;
  setUsername: (value: string) => void;
  setGender: (value: Gender) => void;
  // Live availability under the username field, with suggestions when taken.
  usernameAvailability: UsernameAvailability;
  setEmail: (value: string) => void;
  setPassword: (value: string) => void;
  setConfirmPassword: (value: string) => void;
  errorFor: (field: SignUpField) => string | undefined;
  formError: string | null;
  submitting: boolean;
  submit: () => void;
  emailSuggestions: EmailSuggestions;
};

const GENERIC_SIGN_UP_ERROR = 'Could not create your account — try again';

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return GENERIC_SIGN_UP_ERROR;
}

export function useSignUpViewModel(): SignUpViewModel {
  const { useSessionStore } = useStores();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const signUp = useSessionStore((s) => s.signUp);
  const emailSuggestions = useEmailSuggestions(email, setEmail);
  const usernameAvailability = useUsernameAvailability(username);

  const errors = useMemo<FieldErrors<SignUpField>>(() => {
    const found = validateSignUp({ firstName, lastName, username, gender, email, password, confirmPassword });
    // A username the server says is taken blocks the form like any other error.
    if (found.username === undefined && usernameAvailability.status === 'taken') {
      return { ...found, username: USERNAME_TAKEN_ERROR };
    }
    return found;
  }, [firstName, lastName, username, gender, email, password, confirmPassword, usernameAvailability.status]);

  const errorFor = useCallback(
    (field: SignUpField) => (submitted ? errors[field] : undefined),
    [submitted, errors],
  );

  const submit = useCallback(() => {
    if (!submitted) {
      setSubmitted(true);
    }
    // (A missing gender is one of the errors; the check also narrows its type.)
    if (Object.keys(errors).length > 0 || gender === null) {
      return;
    }
    setFormError(null);
    setSubmitting(true);
    signUp({ firstName, lastName, email, password, username, gender })
      .then((outcome) => {
        if (outcome === 'signed-in') {
          // Straight into the app: the start route sends a signed-in driver to Drive.
          router.replace('/');
          return;
        }
        // Created without a session: sign in with it, email already filled in.
        router.replace({ pathname: '/sign-in', params: { email: email.trim(), created: '1' } });
      })
      .catch((error: unknown) => {
        setFormError(errorMessage(error));
      })
      .finally(() => {
        setSubmitting(false);
      });
  }, [submitted, errors, signUp, firstName, lastName, email, password, username, gender]);

  return {
    firstName,
    lastName,
    username,
    gender,
    email,
    password,
    confirmPassword,
    setFirstName,
    setLastName,
    setUsername,
    setGender,
    usernameAvailability,
    setEmail,
    setPassword,
    setConfirmPassword,
    errorFor,
    formError,
    submitting,
    submit,
    emailSuggestions,
  };
}
