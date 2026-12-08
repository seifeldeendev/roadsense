import { useCallback, useState } from 'react';
import { router, type Href } from 'expo-router';
import { useStores } from '@/models/di/DependenciesProvider';
import { initialsOf } from './initials';

export type AccountViewModel = {
  name: string;
  // "@handle" under the name; null for an account without one.
  usernameLabel: string | null;
  email: string;
  initials: string;
  avatarUri: string | undefined;
  signingOut: boolean;
  open: (href: Href) => void;
  signOut: () => void;
};

export function useAccountViewModel(): AccountViewModel {
  const { useSessionStore } = useStores();
  const user = useSessionStore((s) => s.user);
  const sessionSignOut = useSessionStore((s) => s.signOut);
  const [signingOut, setSigningOut] = useState(false);

  const signOut = useCallback(() => {
    setSigningOut(true);
    void sessionSignOut().finally(() => setSigningOut(false));
  }, [sessionSignOut]);

  const name = user?.name ?? 'Driver';
  return {
    name,
    usernameLabel: user?.username ? `@${user.username}` : null,
    email: user?.email ?? '',
    initials: initialsOf(name),
    avatarUri: user?.avatarUri,
    signingOut,
    open: (href) => router.push(href),
    signOut,
  };
}
