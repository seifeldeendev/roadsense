import { useEffect, useState } from 'react';
import { useDependencies } from '@/models/di/DependenciesProvider';
import { normalizeUsername, USERNAME_TAKEN_ERROR, validateUsername } from '@/models/logic/auth/username';

// Waits this long after the last keystroke before asking the server.
export const USERNAME_CHECK_DEBOUNCE_MS = 450;

export type UsernameStatus = 'idle' | 'invalid' | 'checking' | 'available' | 'taken' | 'unknown';

export type UsernameAvailability = {
  status: UsernameStatus;
  // A line for under the field: the format problem, "available", "taken"…
  message: string | null;
  // Free alternatives to tap when the username is taken.
  suggestions: string[];
};

type Checked = { username: string; status: 'available' | 'taken' | 'unknown'; suggestions: string[] };

const MESSAGES: Record<UsernameStatus, string | null> = {
  idle: null,
  invalid: null,
  checking: 'Checking availability…',
  available: 'Username is available',
  taken: USERNAME_TAKEN_ERROR,
  unknown: "Couldn't check availability right now — you can still continue",
};

// The live, debounced availability of `username`, Google Sign-Up style (used
// at sign-up only: a username is permanent once chosen).
export function useUsernameAvailability(username: string): UsernameAvailability {
  const { auth } = useDependencies();
  const normalized = normalizeUsername(username);
  const formatError = normalized.length === 0 ? null : (validateUsername(normalized) ?? null);
  const wanted = normalized.length > 0 && formatError === null ? normalized : null;
  const [checked, setChecked] = useState<Checked | null>(null);

  useEffect(() => {
    if (wanted === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      auth
        .checkUsername(wanted)
        .then((answer) => {
          if (cancelled) return;
          setChecked({
            username: wanted,
            status: answer.available ? 'available' : 'taken',
            suggestions: answer.available ? [] : answer.suggestions,
          });
        })
        .catch(() => {
          if (!cancelled) setChecked({ username: wanted, status: 'unknown', suggestions: [] });
        });
    }, USERNAME_CHECK_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [wanted, auth]);

  if (formatError !== null) return { status: 'invalid', message: formatError, suggestions: [] };
  if (wanted === null) return { status: 'idle', message: null, suggestions: [] };
  // Only an answer for what is typed now counts.
  const answer = checked !== null && checked.username === wanted ? checked : null;
  const status: UsernameStatus = answer?.status ?? 'checking';
  return { status, message: MESSAGES[status], suggestions: answer?.suggestions ?? [] };
}

