import type { SupabaseClient, User as AuthUser } from '@supabase/supabase-js';
import type { SignUpDetails, User, UsernameCheck } from '../../entities';
import { isGender, normalizeUsername, pickUsernameSuggestions } from '../../logic/auth/username';
import { fullName, splitName } from '../../logic/auth/names';
import type { AuthRepository, ProfileChanges } from '../auth-repository';
import type { Unsubscribe } from '../location-source';
import { FriendlyError, SESSION_EXPIRED_MESSAGE, userFacingError } from './userFacingError';

export const PROVIDER_UNAVAILABLE = 'Not available yet — please sign in with email';
const SIGN_IN_ERROR = 'Could not sign in — try again';
const SIGN_UP_ERROR = 'Could not create your account — try again';
const PROFILE_SAVE_ERROR = 'Could not save your profile — try again';
const USERNAME_CHECK_ERROR = 'Could not check that username — try again';
// A sign-up the database refused after the availability check passed: almost
// always the username being taken in between.
export const SIGN_UP_USERNAME_RACE = 'Could not create your account — that username may have just been taken. Choose another and try again';
const EMAIL_CHANGE_ERROR = 'Could not change your email — try again';
const AVATAR_UPLOAD_ERROR = 'Could not upload your photo — try again';

const AVATAR_BUCKET = 'avatars';
// Signed photo links last a day and are made again on every launch and sign-in.
const SIGNED_URL_TTL_S = 24 * 60 * 60;
// A photo the driver just picked: a file on the phone, not one already uploaded.
const LOCAL_URI = /^(file|content|ph|assets-library|data|blob):/i;

const CONTENT_TYPES: Record<string, { contentType: string; ext: string }> = {
  jpg: { contentType: 'image/jpeg', ext: 'jpg' },
  jpeg: { contentType: 'image/jpeg', ext: 'jpg' },
  png: { contentType: 'image/png', ext: 'png' },
  webp: { contentType: 'image/webp', ext: 'webp' },
  heic: { contentType: 'image/heic', ext: 'heic' },
  heif: { contentType: 'image/heic', ext: 'heic' },
};

type ProfileRow = {
  name: string;
  first_name: string;
  last_name: string;
  username: string | null;
  gender: string | null;
  phone: string | null;
  avatar_path: string | null;
};

const PROFILE_COLUMNS = 'name, first_name, last_name, username, gender, phone, avatar_path';

export type ReadFileBytes = (uri: string) => Promise<ArrayBuffer>;

// The upload's type from the file's extension; the image picker returns JPEG by default.
export function avatarFileType(uri: string): { contentType: string; ext: string } {
  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(uri)?.[1]?.toLowerCase() ?? '';
  return CONTENT_TYPES[ext] ?? CONTENT_TYPES.jpg;
}

// Digits with an optional leading "+": the form the profiles.phone check accepts.
export function normalizePhone(phone: string | undefined): string | null {
  const compact = phone?.replace(/[\s()-]/g, '') ?? '';
  return compact.length === 0 ? null : compact;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Sign-in, sign-up and the profile, on Supabase Auth, public.profiles and the
// private avatars bucket. The sign-up trigger creates the profile row: this
// class only ever reads and updates it.
export class SupabaseAuthRepository implements AuthRepository {
  private signingOut = false;

  constructor(
    private readonly client: SupabaseClient,
    private readonly readFileBytes: ReadFileBytes,
    private readonly now: () => number = Date.now,
  ) {}

  async signIn(email: string, password: string): Promise<User> {
    const { data, error } = await this.client.auth.signInWithPassword({ email: normalizeEmail(email), password });
    if (error !== null || data.user === null) throw userFacingError(error, SIGN_IN_ERROR);
    return this.toUser(data.user, null);
  }

  async signUp({ firstName, lastName, email, password, username, gender }: SignUpDetails): Promise<User | null> {
    const { data, error } = await this.client.auth.signUp({
      email: normalizeEmail(email),
      password,
      // The sign-up trigger fills the profile from this metadata.
      options: {
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          name: fullName(firstName, lastName),
          username: normalizeUsername(username),
          gender,
        },
      },
    });
    if (error !== null) {
      // The trigger's insert failing surfaces as a generic 500 from Auth.
      const status = (error as { status?: unknown }).status;
      if (typeof status === 'number' && status >= 500 && /database error/i.test(error.message)) {
        throw new FriendlyError(SIGN_UP_USERNAME_RACE);
      }
      throw userFacingError(error, SIGN_UP_ERROR);
    }
    // Normally the new account comes back signed in. If the project ever asks
    // for email confirmation there is no session yet, and the driver signs in.
    if (data.session === null || data.user === null) return null;
    return this.toUser(data.user, null);
  }

  async signInWithProvider(): Promise<User> {
    throw new FriendlyError(PROVIDER_UNAVAILABLE);
  }

  async checkUsername(candidate: string): Promise<UsernameCheck> {
    const { data, error } = await this.client.rpc('check_username_availability', { candidate });
    if (error !== null || data === null || typeof data !== 'object') throw userFacingError(error, USERNAME_CHECK_ERROR);
    const answer = data as Partial<Record<keyof UsernameCheck, unknown>>;
    const username = typeof answer.username === 'string' ? answer.username : normalizeUsername(candidate);
    const available = answer.available === true;
    return {
      username,
      valid: answer.valid === true,
      available,
      suggestions: available || !Array.isArray(answer.suggestions) ? [] : pickUsernameSuggestions(answer.suggestions, username),
    };
  }

  async updateProfile(user: User, changes: ProfileChanges): Promise<User> {
    const authUser = await this.currentAuthUser();
    const userId = authUser.id;

    // The email first: if it is refused, nothing else has changed. A new
    // address takes effect only once the driver confirms it.
    const email = normalizeEmail(changes.email);
    if (email !== normalizeEmail(authUser.email ?? '')) {
      const { error } = await this.client.auth.updateUser({ email });
      if (error !== null) throw userFacingError(error, EMAIL_CHANGE_ERROR);
    }

    const { data: current, error: readError } = await this.client
      .from('profiles')
      .select('avatar_path')
      .eq('id', userId)
      .maybeSingle<Pick<ProfileRow, 'avatar_path'>>();
    if (readError !== null) throw userFacingError(readError, PROFILE_SAVE_ERROR);
    const oldPath = current?.avatar_path ?? null;

    let newPath = oldPath;
    let uploaded: string | null = null;
    if (changes.avatarUri === undefined || changes.avatarUri.length === 0) {
      newPath = null;
    } else if (changes.avatarUri !== user.avatarUri && LOCAL_URI.test(changes.avatarUri)) {
      uploaded = await this.uploadAvatar(userId, changes.avatarUri);
      newPath = uploaded;
    }

    // Username and gender are never sent: they are permanent after sign-up.
    // `name` is sent too, though the profiles_sync_name trigger derives it anyway.
    const firstName = changes.firstName.trim();
    const lastName = changes.lastName.trim();
    const name = fullName(firstName, lastName);
    const phone = normalizePhone(changes.phone);
    const { error: updateError } = await this.client
      .from('profiles')
      .update({ first_name: firstName, last_name: lastName, name, phone, avatar_path: newPath })
      .eq('id', userId);
    if (updateError !== null) {
      if (uploaded !== null) await this.removeAvatar(uploaded);
      throw userFacingError(updateError, PROFILE_SAVE_ERROR);
    }
    if (oldPath !== null && oldPath !== newPath) await this.removeAvatar(oldPath);

    const avatarUri =
      newPath === null ? undefined : newPath === oldPath ? user.avatarUri : await this.signedUrl(newPath);
    return {
      id: userId,
      name,
      firstName,
      lastName,
      email: authUser.email ?? user.email,
      username: user.username,
      gender: user.gender,
      phone: phone ?? undefined,
      avatarUri,
    };
  }

  async signOut(): Promise<void> {
    this.signingOut = true;
    try {
      const { error } = await this.client.auth.signOut();
      // Offline or already expired: still forget the session on this phone.
      if (error !== null) await this.client.auth.signOut({ scope: 'local' });
    } catch {
      await this.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    } finally {
      this.signingOut = false;
    }
  }

  async restoreSession(saved: User | null): Promise<User | null> {
    const { data, error } = await this.client.auth.getSession();
    if (error !== null || data.session === null) return null;
    return this.toUser(data.session.user, saved);
  }

  onSessionEnded(listener: () => void): Unsubscribe {
    const { data } = this.client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && !this.signingOut) listener();
    });
    return () => data.subscription.unsubscribe();
  }

  private async currentAuthUser(): Promise<AuthUser> {
    const { data, error } = await this.client.auth.getSession();
    if (error !== null || data.session === null) throw new FriendlyError(SESSION_EXPIRED_MESSAGE);
    return data.session.user;
  }

  // The app's User: email from the auth session, the rest from public.profiles.
  // If the profile cannot be read (e.g. offline), the user remembered from the
  // last run, or the sign-up metadata, stands in so the driver is not locked out.
  private async toUser(authUser: AuthUser, saved: User | null): Promise<User> {
    const email = authUser.email ?? '';
    const metadataName = typeof authUser.user_metadata?.name === 'string' ? authUser.user_metadata.name : '';
    const fallback: User =
      saved !== null && saved.id === authUser.id
        ? { ...saved, email }
        : { id: authUser.id, name: metadataName || email.split('@')[0] || 'Driver', email };
    try {
      const { data, error } = await this.client
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', authUser.id)
        .maybeSingle<ProfileRow>();
      if (error !== null || data === null) return fallback;
      const name = data.name.length > 0 ? data.name : fallback.name;
      return {
        id: authUser.id,
        name,
        // Accounts saved before first/last names existed: split the display name.
        firstName: data.first_name || splitName(name).firstName,
        lastName: data.last_name || splitName(name).lastName,
        email,
        username: data.username ?? undefined,
        gender: isGender(data.gender) ? data.gender : undefined,
        phone: data.phone ?? undefined,
        avatarUri: data.avatar_path === null ? undefined : await this.signedUrl(data.avatar_path),
      };
    } catch {
      return fallback;
    }
  }

  private async uploadAvatar(userId: string, uri: string): Promise<string> {
    const { contentType, ext } = avatarFileType(uri);
    const path = `${userId}/avatar-${this.now()}.${ext}`;
    let bytes: ArrayBuffer;
    try {
      bytes = await this.readFileBytes(uri);
    } catch {
      throw new FriendlyError('Could not read that photo — choose another one');
    }
    if (bytes.byteLength === 0) throw new FriendlyError('That photo is empty — choose another one');
    const { error } = await this.client.storage.from(AVATAR_BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (error !== null) throw userFacingError(error, AVATAR_UPLOAD_ERROR);
    return path;
  }

  // Best effort: a leftover file costs storage, not correctness.
  private async removeAvatar(path: string): Promise<void> {
    await this.client.storage
      .from(AVATAR_BUCKET)
      .remove([path])
      .catch(() => undefined);
  }

  // A link to the private photo; without one the profile shows initials instead.
  private async signedUrl(path: string): Promise<string | undefined> {
    try {
      const { data, error } = await this.client.storage.from(AVATAR_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_S);
      return error !== null ? undefined : data.signedUrl;
    } catch {
      return undefined;
    }
  }
}
