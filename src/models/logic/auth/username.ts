import type { Gender } from '../../entities';

// The usernames profiles accept: lowercase letters, digits, "." and "_", 3–24 long.
export const USERNAME_PATTERN = /^[a-z0-9._]{3,24}$/;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 24;
// The most suggestions shown under a taken username.
export const MAX_USERNAME_SUGGESTIONS = 4;

export const USERNAME_REQUIRED_ERROR = 'Choose a username';
export const USERNAME_SHORT_ERROR = `Use at least ${USERNAME_MIN_LENGTH} characters`;
export const USERNAME_LONG_ERROR = `Use at most ${USERNAME_MAX_LENGTH} characters`;
export const USERNAME_CHARACTERS_ERROR = 'Use only letters, numbers, dots and underscores';
export const USERNAME_TAKEN_ERROR = 'That username is taken — try another';
export const GENDER_REQUIRED_ERROR = 'Choose Male or Female';

export const GENDERS: readonly Gender[] = ['male', 'female'];

// As it is saved: trimmed, no leading "@", lowercase.
export function normalizeUsername(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(value: string): string | undefined {
  const username = normalizeUsername(value);
  if (username.length === 0) return USERNAME_REQUIRED_ERROR;
  if (/[^a-z0-9._]/.test(username)) return USERNAME_CHARACTERS_ERROR;
  if (username.length < USERNAME_MIN_LENGTH) return USERNAME_SHORT_ERROR;
  if (username.length > USERNAME_MAX_LENGTH) return USERNAME_LONG_ERROR;
  return undefined;
}

export function isGender(value: unknown): value is Gender {
  return typeof value === 'string' && (GENDERS as readonly string[]).includes(value);
}

export function validateGender(value: Gender | null | undefined): string | undefined {
  return isGender(value) ? undefined : GENDER_REQUIRED_ERROR;
}

// The suggestions worth showing: valid, distinct, not the name already tried,
// at most MAX_USERNAME_SUGGESTIONS, in the order given.
export function pickUsernameSuggestions(suggestions: readonly unknown[], tried: string): string[] {
  const taken = normalizeUsername(tried);
  const picked: string[] = [];
  for (const raw of suggestions) {
    if (typeof raw !== 'string') continue;
    const username = normalizeUsername(raw);
    if (!USERNAME_PATTERN.test(username) || username === taken || picked.includes(username)) continue;
    picked.push(username);
    if (picked.length === MAX_USERNAME_SUGGESTIONS) break;
  }
  return picked;
}
