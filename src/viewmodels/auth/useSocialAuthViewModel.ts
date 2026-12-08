import { useCallback, useState } from 'react';
import { useStores } from '@/models/di/DependenciesProvider';
import type { AuthProvider } from '@/models/entities';

export type SocialAuthViewModel = {
  pendingProvider: AuthProvider | null;
  error: string | null;
  continueWith: (provider: AuthProvider) => void;
};

const PROVIDER_LABEL: Record<AuthProvider, string> = {
  google: 'Google',
  apple: 'Apple',
};

export function useSocialAuthViewModel(): SocialAuthViewModel {
  const { useSessionStore } = useStores();
  const [pendingProvider, setPendingProvider] = useState<AuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signInWithProvider = useSessionStore((s) => s.signInWithProvider);

  const continueWith = useCallback(
    (provider: AuthProvider) => {
      if (pendingProvider !== null) return;
      setError(null);
      setPendingProvider(provider);
      signInWithProvider(provider)
        .catch((err: unknown) => {
          // The Model's messages are written for drivers (e.g. a provider that
          // is not available yet); anything else gets a generic retry message.
          setError(
            err instanceof Error && err.message.length > 0
              ? err.message
              : `Couldn't continue with ${PROVIDER_LABEL[provider]} — try again`,
          );
        })
        .finally(() => {
          setPendingProvider(null);
        });
    },
    [pendingProvider, signInWithProvider],
  );

  return { pendingProvider, error, continueWith };
}
