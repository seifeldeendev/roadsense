// Turns any Supabase failure (Auth, PostgREST, Storage or the network) into an
// Error whose message is safe to show a driver. Raw Postgres or AuthApiError
// text never reaches the UI: unknown failures get the caller's fallback.

type ErrorShape = {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
};

export const NETWORK_MESSAGE = 'No connection to RoadSense — check your internet and try again';
export const SESSION_EXPIRED_MESSAGE = 'Your session has ended — please sign in again';
export const IDENTITY_LOCKED_MESSAGE = 'Your username and gender are permanent and cannot be changed';

// Messages already written for drivers pass through unchanged.
export class FriendlyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FriendlyError';
  }
}

const AUTH_CODES: Record<string, string> = {
  invalid_credentials: 'Incorrect email or password',
  email_not_confirmed: 'Confirm your email first — check your inbox for the link',
  user_already_exists: 'An account with this email already exists',
  email_exists: 'An account with this email already exists',
  weak_password: 'Choose a stronger password',
  same_password: 'Your new password must be different from the old one',
  email_address_invalid: 'Enter a valid email address',
  email_address_not_authorized: 'This email address cannot be used — try another one',
  signup_disabled: 'New sign-ups are closed right now',
  over_email_send_rate_limit: 'Too many emails sent — wait a few minutes and try again',
  over_request_rate_limit: 'Too many attempts — wait a moment and try again',
  user_banned: 'This account has been suspended',
  session_expired: SESSION_EXPIRED_MESSAGE,
  session_not_found: SESSION_EXPIRED_MESSAGE,
  refresh_token_not_found: SESSION_EXPIRED_MESSAGE,
  refresh_token_already_used: SESSION_EXPIRED_MESSAGE,
};

const POSTGRES_CODES: Record<string, string> = {
  '23514': 'Some of these values are not allowed — check them and try again',
  '23505': 'That has already been saved',
  '23503': 'That item no longer exists',
  '42501': 'You do not have permission to do that — try signing in again',
  PGRST301: SESSION_EXPIRED_MESSAGE,
  PGRST303: SESSION_EXPIRED_MESSAGE,
  // profiles_lock_identity: username and gender are set once at sign-up.
  RS001: IDENTITY_LOCKED_MESSAGE,
};

const STORAGE_STATUS: Record<string, string> = {
  '413': 'That photo is too large — choose one under 5 MB',
  '415': 'That file type is not supported — choose a JPEG, PNG, WebP or HEIC photo',
  '403': 'You do not have permission to change that photo',
};

function isNetworkFailure(error: ErrorShape): boolean {
  const name = typeof error.name === 'string' ? error.name : '';
  const message = typeof error.message === 'string' ? error.message : '';
  return (
    name === 'AuthRetryableFetchError' ||
    name === 'TimeoutError' ||
    name === 'StorageUnknownError' ||
    /network request failed|failed to fetch|network error|load failed/i.test(message)
  );
}

export function userFacingError(error: unknown, fallback: string): Error {
  if (error instanceof FriendlyError) return error;
  if (typeof error !== 'object' || error === null) return new FriendlyError(fallback);
  const shape = error as ErrorShape;
  if (isNetworkFailure(shape)) return new FriendlyError(NETWORK_MESSAGE);

  const code = typeof shape.code === 'string' ? shape.code : undefined;
  if (code !== undefined) {
    const known = AUTH_CODES[code] ?? POSTGRES_CODES[code];
    if (known !== undefined) return new FriendlyError(known);
  }

  const name = typeof shape.name === 'string' ? shape.name : '';
  if (name.startsWith('Storage')) {
    const status = shape.statusCode ?? shape.status;
    const known = status === undefined ? undefined : STORAGE_STATUS[String(status)];
    if (known !== undefined) return new FriendlyError(known);
  }
  if (name.startsWith('Auth') && (shape.status === 401 || shape.status === 403)) {
    return new FriendlyError(SESSION_EXPIRED_MESSAGE);
  }
  return new FriendlyError(fallback);
}
