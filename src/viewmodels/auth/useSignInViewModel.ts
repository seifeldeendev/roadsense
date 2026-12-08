import { useCallback, useMemo, useState } from 'react';
import { useStores } from '@/models/di/DependenciesProvider';
import {
  validateSignIn,
  type FieldErrors,
} from '@/models/logic/auth/validateAuthForm';
import { useEmailSuggestions, type EmailSuggestions } from '../shared/useEmailSuggestions';

export type SignInField = 'email' | 'password';

// Shown on sign-in after an account was created without signing in.
export const ACCOUNT_CREATED_NOTICE = 'Your account is ready — enter your password to sign in.';

// What the sign-in route was opened with (from sign-up).
export type SignInParams = {
  email?: string;
  created?: string;
};

export type SignInViewModel = {
  email: string;
  password: string;
  setEmail: (value: string) => void;
  setPassword: (value: string) => void;
  errorFor: (field: SignInField) => string | undefined;
  formError: string | null;
  submitting: boolean;
  submit: () => void;
  // A friendly note above the form (after sign-up), or null.
  notice: string | null;
  emailSuggestions: EmailSuggestions;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return 'Could not sign in — try again';
}

export function useSignInViewModel(params: SignInParams = {}): SignInViewModel {
  const { useSessionStore } = useStores();
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const signIn = useSessionStore((s) => s.signIn);
  const emailSuggestions = useEmailSuggestions(email, setEmail);
  const notice = params.created === '1' ? ACCOUNT_CREATED_NOTICE : null;

  const errors = useMemo<FieldErrors<SignInField>>(
    () => validateSignIn({ email, password }),
    [email, password],
  );

  const errorFor = useCallback(
    (field: SignInField) => (submitted ? errors[field] : undefined),
    [submitted, errors],
  );

  const submit = useCallback(() => {
    if (!submitted) {
      setSubmitted(true);
    }
    if (Object.keys(errors).length > 0) {
      return;
    }
    setFormError(null);
    setSubmitting(true);
    signIn(email, password)
      .catch((error: unknown) => {
        setFormError(errorMessage(error));
      })
      .finally(() => {
        setSubmitting(false);
      });
  }, [submitted, errors, signIn, email, password]);

  return {
    email,
    password,
    setEmail,
    setPassword,
    errorFor,
    formError,
    submitting,
    submit,
    notice,
    emailSuggestions,
  };
}
