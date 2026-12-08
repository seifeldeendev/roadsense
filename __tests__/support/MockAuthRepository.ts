import type { User, AuthProvider, SignUpDetails, UsernameCheck } from '../../src/models/entities';
import { fullName } from '../../src/models/logic/auth/names';
import { normalizeUsername, USERNAME_PATTERN, USERNAME_TAKEN_ERROR } from '../../src/models/logic/auth/username';
import type { AuthRepository, ProfileChanges, Unsubscribe } from '../../src/models/repositories';

// The in-memory account tests sign in with.
export const DEMO_CREDENTIALS = {
  email: 'demo@roadsense.app',
  password: 'Drive2026',
} as const;

const AUTH_DELAY_MS = 600;

type StoredUser = User & { password: string };

const DEMO_USER: StoredUser = {
  id: 'user-demo',
  name: 'Demo Driver',
  firstName: 'Demo',
  lastName: 'Driver',
  email: DEMO_CREDENTIALS.email,
  username: 'demo.driver',
  gender: 'male',
  password: DEMO_CREDENTIALS.password,
};

function delay(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, AUTH_DELAY_MS));
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toUser(user: StoredUser): User {
  return {
    id: user.id,
    name: user.name,
    ...(user.firstName !== undefined ? { firstName: user.firstName } : {}),
    ...(user.lastName !== undefined ? { lastName: user.lastName } : {}),
    email: user.email,
    username: user.username,
    gender: user.gender,
    phone: user.phone,
    avatarUri: user.avatarUri,
  };
}

export class MockAuthRepository implements AuthRepository {
  private users: StoredUser[];

  constructor(users: StoredUser[] = [DEMO_USER]) {
    this.users = users.map((user) => ({ ...user }));
  }

  async signIn(email: string, password: string): Promise<User> {
    await delay();
    const match = this.users.find(
      (user) =>
        user.email === normalizeEmail(email) && user.password === password,
    );
    if (match === undefined) {
      throw new Error('Incorrect email or password');
    }
    return toUser(match);
  }

  async signUp({ firstName, lastName, email, password, username, gender }: SignUpDetails): Promise<User> {
    await delay();
    const normalized = normalizeEmail(email);
    const exists = this.users.some((user) => user.email === normalized);
    if (exists) {
      throw new Error('An account with this email already exists');
    }
    if (this.usernameTaken(username, null)) throw new Error(USERNAME_TAKEN_ERROR);
    const created: StoredUser = {
      id: `user-${Date.now()}`,
      name: fullName(firstName, lastName),
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: normalized,
      username: normalizeUsername(username),
      gender,
      password,
    };
    this.users.push(created);
    return toUser(created);
  }

  async signInWithProvider(provider: AuthProvider): Promise<User> {
    await delay();
    const label = provider === 'google' ? 'Google' : 'Apple';
    return {
      id: `user-${provider}`,
      name: `${label} Driver`,
      email: `${provider}.driver@roadsense.app`,
    };
  }

  async updateProfile(user: User, changes: ProfileChanges): Promise<User> {
    await delay();
    const email = normalizeEmail(changes.email);
    const taken = this.users.some((stored) => stored.email === email && stored.id !== user.id);
    if (taken) {
      throw new Error('An account with this email already exists');
    }
    const phone = changes.phone?.trim();
    const updated: User = {
      ...user,
      name: fullName(changes.firstName, changes.lastName),
      firstName: changes.firstName.trim(),
      lastName: changes.lastName.trim(),
      email,
      phone: phone === undefined || phone.length === 0 ? undefined : phone,
      avatarUri: changes.avatarUri,
    };
    // Provider sign-ins are not stored, so only stored accounts are kept in sync.
    const stored = this.users.find((candidate) => candidate.id === user.id);
    if (stored !== undefined) Object.assign(stored, updated);
    return updated;
  }

  async checkUsername(candidate: string): Promise<UsernameCheck> {
    const username = normalizeUsername(candidate);
    const valid = USERNAME_PATTERN.test(username);
    const available = valid && !this.usernameTaken(username, null);
    const suggestions = !valid || available
      ? []
      : [`${username}7`, `${username}_26`, `${username}.eg`, `${username}42`].filter((s) => !this.usernameTaken(s, null));
    return { username, valid, available, suggestions };
  }

  private usernameTaken(username: string, exceptId: string | null): boolean {
    const wanted = normalizeUsername(username);
    return this.users.some((user) => user.id !== exceptId && user.username === wanted);
  }

  async signOut(): Promise<void> {
    await delay();
  }

  // The mock has no server session: the remembered user is still signed in.
  async restoreSession(saved: User | null): Promise<User | null> {
    return saved;
  }

  // A mock session never expires.
  onSessionEnded(): Unsubscribe {
    return () => undefined;
  }
}
