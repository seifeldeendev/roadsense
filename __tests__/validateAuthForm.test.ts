import { describe, expect, it } from '@jest/globals';
import {
  CONFIRM_MISMATCH_ERROR,
  EMAIL_INVALID_ERROR,
  EMAIL_REQUIRED_ERROR,
  FIRST_NAME_ERROR,
  LAST_NAME_ERROR,
  NAME_CHARACTERS_ERROR,
  NAME_TOO_LONG_ERROR,
  validateFirstName,
  validateLastName,
  PASSWORD_REQUIRED_ERROR,
  PASSWORD_WEAK_ERROR,
  validateSignIn,
  validateSignUp,
} from '../src/models/logic/auth/validateAuthForm';

describe('validateSignIn', () => {
  it('requires an email', () => {
    expect(validateSignIn({ email: '', password: 'Drive2026' })).toEqual({
      email: EMAIL_REQUIRED_ERROR,
    });
  });

  it('rejects malformed emails', () => {
    expect(validateSignIn({ email: 'demo@roadsense', password: 'x' })).toEqual({
      email: EMAIL_INVALID_ERROR,
    });
    expect(
      validateSignIn({ email: 'demo roadsense.app', password: 'x' }),
    ).toEqual({ email: EMAIL_INVALID_ERROR });
  });

  it('requires a password', () => {
    expect(validateSignIn({ email: 'demo@roadsense.app', password: '' })).toEqual({
      password: PASSWORD_REQUIRED_ERROR,
    });
  });

  it('accepts a well-formed sign-in form', () => {
    expect(
      validateSignIn({ email: 'demo@roadsense.app', password: 'Drive2026' }),
    ).toEqual({});
  });
});

describe('first and last name', () => {
  it('requires both, each up to 40 characters', () => {
    expect(validateFirstName('   ')).toBe(FIRST_NAME_ERROR);
    expect(validateLastName('')).toBe(LAST_NAME_ERROR);
    expect(validateFirstName('A'.repeat(41))).toBe(NAME_TOO_LONG_ERROR);
    expect(validateLastName('B'.repeat(40))).toBeUndefined();
  });

  it('accepts real names in English and Arabic, with hyphens, apostrophes and spaces', () => {
    for (const name of ['Nour', 'El-Deen', "O'Brien", 'Abd El Rahman', 'نور', 'عبد الرحمن', 'J.']) {
      expect(validateFirstName(name)).toBeUndefined();
      expect(validateLastName(name)).toBeUndefined();
    }
  });

  it('rejects digits and symbols with a friendly message', () => {
    for (const name of ['Nour2', 'nour@gmail', 'Seif_1', 'a,b', '<b>']) {
      expect(validateFirstName(name)).toBe(NAME_CHARACTERS_ERROR);
    }
  });

  it('reports each missing name on its own field at sign-up', () => {
    const errors = validateSignUp({
      firstName: ' ',
      lastName: '',
      username: 'nour.driver',
      gender: 'female',
      email: 'a@b.c',
      password: 'Drive2026',
      confirmPassword: 'Drive2026',
    });
    expect(errors).toEqual({ firstName: FIRST_NAME_ERROR, lastName: LAST_NAME_ERROR });
  });
});

describe('validateSignUp', () => {
  it('flags every invalid field at once', () => {
    const errors = validateSignUp({
      firstName: '',
      lastName: 'Hassan',
      username: 'nour.driver',
      gender: 'female',
      email: 'nope',
      password: 'short',
      confirmPassword: '',
    });
    expect(errors.firstName).toBe(FIRST_NAME_ERROR);
    expect(errors.email).toBe(EMAIL_INVALID_ERROR);
    expect(errors.password).toBe(PASSWORD_WEAK_ERROR);
  });

  it('rejects passwords shorter than eight characters', () => {
    expect(
      validateSignUp({
        firstName: 'Demo',
        lastName: 'Driver',
        username: 'nour.driver',
        gender: 'female',
        email: 'a@b.c',
        password: 'Dri2026',
        confirmPassword: 'Dri2026',
      }).password,
    ).toBe(PASSWORD_WEAK_ERROR);
  });

  it('rejects passwords without a number', () => {
    expect(
      validateSignUp({
        firstName: 'Demo',
        lastName: 'Driver',
        username: 'nour.driver',
        gender: 'female',
        email: 'a@b.c',
        password: 'Passwword',
        confirmPassword: 'Passwword',
      }).password,
    ).toBe(PASSWORD_WEAK_ERROR);
  });

  it('rejects passwords without a letter', () => {
    expect(
      validateSignUp({
        firstName: 'Demo',
        lastName: 'Driver',
        username: 'nour.driver',
        gender: 'female',
        email: 'a@b.c',
        password: '12345678',
        confirmPassword: '12345678',
      }).password,
    ).toBe(PASSWORD_WEAK_ERROR);
  });

  it('accepts passwords with a letter and a number at eight characters', () => {
    expect(
      validateSignUp({
        firstName: 'Demo',
        lastName: 'Driver',
        username: 'nour.driver',
        gender: 'female',
        email: 'a@b.c',
        password: 'Drive2026',
        confirmPassword: 'Drive2026',
      }).password,
    ).toBeUndefined();
  });

  it('rejects mismatched confirmation on its own', () => {
    const errors = validateSignUp({
      firstName: 'Demo',
      lastName: 'Driver',
      username: 'nour.driver',
      gender: 'female',
      email: 'a@b.c',
      password: 'Drive2026',
      confirmPassword: 'Drive2016',
    });
    expect(errors).toEqual({ confirmPassword: CONFIRM_MISMATCH_ERROR });
  });

  it('accepts a complete valid form', () => {
    expect(
      validateSignUp({
        firstName: 'Demo',
        lastName: 'Driver',
        username: 'nour.driver',
        gender: 'female',
        email: 'driver@roadsense.app',
        password: 'Drive2026',
        confirmPassword: 'Drive2026',
      }),
    ).toEqual({});
  });
});
