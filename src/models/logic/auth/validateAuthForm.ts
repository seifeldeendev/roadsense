import type { Gender } from '../../entities';
import { validateGender, validateUsername } from './username';

export type SignInFormInput = {
  email: string;
  password: string;
};

export type SignUpFormInput = {
  firstName: string;
  lastName: string;
  username: string;
  gender: Gender | null;
  email: string;
  password: string;
  confirmPassword: string;
};

export type SignUpFormField = 'firstName' | 'lastName' | 'username' | 'gender' | 'email' | 'password' | 'confirmPassword';

export type FieldErrors<Fields extends string> = Partial<Record<Fields, string>>;

export const FIRST_NAME_ERROR = 'Enter your first name';
export const LAST_NAME_ERROR = 'Enter your last name';
export const EMAIL_REQUIRED_ERROR = 'Email is required';
export const EMAIL_INVALID_ERROR = 'Enter a valid email address';
export const PASSWORD_REQUIRED_ERROR = 'Password is required';
export const PASSWORD_WEAK_ERROR = 'Use at least 8 characters with a letter and a number';
export const CONFIRM_MISMATCH_ERROR = "Passwords don't match";

// Deliberately simple, RFC-ish shape check: local part, "@", domain with a dot.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The longest first or last name a profile stores (profiles.first_name / last_name).
export const NAME_PART_MAX_LENGTH = 40;
export const NAME_TOO_LONG_ERROR = `Keep it to ${NAME_PART_MAX_LENGTH} characters or fewer`;
export const NAME_CHARACTERS_ERROR = 'Use letters only (spaces, hyphens and apostrophes are fine)';

// Digits and symbols that never belong in a name. Letters in any script (Arabic
// included), spaces, hyphens, apostrophes and dots are fine.
const NOT_IN_NAMES = /[0-9@#$%^&*()_+=!?<>{}[\]\/|~`";:,،؟]/;

function validateNamePart(value: string, missing: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) return missing;
  if (trimmed.length > NAME_PART_MAX_LENGTH) return NAME_TOO_LONG_ERROR;
  if (NOT_IN_NAMES.test(trimmed)) return NAME_CHARACTERS_ERROR;
  return undefined;
}

export function validateFirstName(value: string): string | undefined {
  return validateNamePart(value, FIRST_NAME_ERROR);
}

export function validateLastName(value: string): string | undefined {
  return validateNamePart(value, LAST_NAME_ERROR);
}

export function validateEmail(value: string): string | undefined {
  if (value.trim().length === 0) {
    return EMAIL_REQUIRED_ERROR;
  }
  if (!EMAIL_PATTERN.test(value.trim())) {
    return EMAIL_INVALID_ERROR;
  }
  return undefined;
}

export function validatePassword(value: string): string | undefined {
  if (value.length === 0) {
    return PASSWORD_REQUIRED_ERROR;
  }
  const hasLetter = /[A-Za-z]/.test(value);
  const hasNumber = /\d/.test(value);
  if (value.length < 8 || !hasLetter || !hasNumber) {
    return PASSWORD_WEAK_ERROR;
  }
  return undefined;
}

export function validateSignIn(
  input: SignInFormInput,
): FieldErrors<'email' | 'password'> {
  const errors: FieldErrors<'email' | 'password'> = {
    email: validateEmail(input.email),
    password: input.password.length === 0 ? PASSWORD_REQUIRED_ERROR : undefined,
  };
  return compact(errors);
}

export function validateSignUp(
  input: SignUpFormInput,
): FieldErrors<SignUpFormField> {
  const errors: FieldErrors<SignUpFormField> = {
    firstName: validateFirstName(input.firstName),
    lastName: validateLastName(input.lastName),
    username: validateUsername(input.username),
    gender: validateGender(input.gender),
    email: validateEmail(input.email),
    password: validatePassword(input.password),
    confirmPassword:
      input.confirmPassword === input.password
        ? undefined
        : CONFIRM_MISMATCH_ERROR,
  };
  return compact(errors);
}

function compact<Fields extends string>(
  errors: Partial<Record<Fields, string | undefined>>,
): FieldErrors<Fields> {
  const result: Record<string, string> = {};
  for (const [field, rawMessage] of Object.entries(errors)) {
    if (typeof rawMessage === 'string') {
      result[field] = rawMessage;
    }
  }
  return result as FieldErrors<Fields>;
}
