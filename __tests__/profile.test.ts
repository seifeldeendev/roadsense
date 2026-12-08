import { describe, expect, it } from '@jest/globals';
import type { ProfileChanges } from '../src/models/repositories';
import { MockAuthRepository } from './support/MockAuthRepository';
import { EMAIL_INVALID_ERROR, FIRST_NAME_ERROR, LAST_NAME_ERROR } from '../src/models/logic/auth/validateAuthForm';
import { PHONE_ERROR, validatePhone, validateProfile } from '../src/models/logic/auth/validateProfile';

describe('validateProfile', () => {
  it('accepts a complete profile', () => {
    expect(validateProfile({ firstName: 'Seif', lastName: 'Saleem', email: 'seif@example.com', phone: '+20 100 123 4567' })).toEqual({});
  });

  it('treats the phone as optional', () => {
    expect(validateProfile({ firstName: 'Seif', lastName: 'Saleem', email: 'seif@example.com', phone: '' })).toEqual({});
  });

  it('reports every invalid field', () => {
    expect(validateProfile({ firstName: '', lastName: ' ', email: 'nope', phone: '12ab' })).toEqual({
      firstName: FIRST_NAME_ERROR,
      lastName: LAST_NAME_ERROR,
      email: EMAIL_INVALID_ERROR,
      phone: PHONE_ERROR,
    });
  });
});

describe('validatePhone', () => {
  it('allows spaces, dashes and a leading plus', () => {
    expect(validatePhone('+20 100-123-4567')).toBeUndefined();
    expect(validatePhone('01001234567')).toBeUndefined();
  });

  it('rejects too short or non-numeric numbers', () => {
    expect(validatePhone('12345')).toBe(PHONE_ERROR);
    expect(validatePhone('phone')).toBe(PHONE_ERROR);
  });
});

describe('MockAuthRepository.updateProfile', () => {
  const stored = [
    { id: 'u1', name: 'Demo Driver', email: 'demo@roadsense.app', username: 'demo', gender: 'male' as const, password: 'Drive2026' },
    { id: 'u2', name: 'Other', email: 'other@roadsense.app', username: 'other', gender: 'female' as const, password: 'Drive2026' },
  ];

  it('saves the changes so the next sign-in sees them', async () => {
    const repo = new MockAuthRepository(stored);
    const user = await repo.signIn('demo@roadsense.app', 'Drive2026');
    const updated = await repo.updateProfile(user, {
      firstName: '  Seif  ',
      lastName: ' Saleem ',
      email: 'Seif@Example.com',
      phone: ' +20 100 123 4567 ',
      avatarUri: 'file:///photo.jpg',
    });
    expect(updated).toEqual({
      id: 'u1',
      name: 'Seif Saleem',
      firstName: 'Seif',
      lastName: 'Saleem',
      email: 'seif@example.com',
      // Permanent: kept from sign-up.
      username: 'demo',
      gender: 'male',
      phone: '+20 100 123 4567',
      avatarUri: 'file:///photo.jpg',
    });
    await expect(repo.signIn('seif@example.com', 'Drive2026')).resolves.toEqual(updated);
  });

  it('clears an emptied phone and photo', async () => {
    const repo = new MockAuthRepository(stored);
    const user = await repo.signIn('demo@roadsense.app', 'Drive2026');
    const updated = await repo.updateProfile(user, { firstName: 'Demo', lastName: 'Driver', email: user.email, phone: '  ', avatarUri: undefined });
    expect(updated.phone).toBeUndefined();
    expect(updated.avatarUri).toBeUndefined();
  });

  it("refuses another account's email", async () => {
    const repo = new MockAuthRepository(stored);
    const user = await repo.signIn('demo@roadsense.app', 'Drive2026');
    await expect(
      repo.updateProfile(user, { firstName: 'Demo', lastName: 'Driver', email: 'other@roadsense.app', phone: undefined, avatarUri: undefined }),
    ).rejects.toThrow('An account with this email already exists');
  });

  it('keeps the username and gender chosen at sign-up, whatever else is sent', async () => {
    const repo = new MockAuthRepository(stored);
    const user = await repo.signIn('demo@roadsense.app', 'Drive2026');
    const sneaky = { firstName: 'Demo', lastName: 'Driver', email: user.email, username: 'other', gender: 'female' } as unknown as ProfileChanges;
    const updated = await repo.updateProfile(user, sneaky);
    expect(updated).toMatchObject({ username: 'demo', gender: 'male' });
    await expect(repo.signIn('demo@roadsense.app', 'Drive2026')).resolves.toMatchObject({ username: 'demo', gender: 'male' });
  });
});
