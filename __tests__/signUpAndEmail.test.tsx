import { act, renderHook } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { createElement, type ReactNode } from 'react';
import type { User } from '@/models/entities';
import type { AuthRepository } from '@/models/repositories';
import { createDependencies } from '@/models/di/dependencies';
import { DependenciesProvider } from '@/models/di/DependenciesProvider';
import { completeEmail, EMAIL_DOMAINS, suggestEmailDomains } from '@/models/logic/auth/emailDomainSuggestions';
import { createStores } from '@/models/stores/createStores';
import { ACCOUNT_CREATED_NOTICE, useSignInViewModel } from '@/viewmodels/auth/useSignInViewModel';
import { useSignUpViewModel } from '@/viewmodels/auth/useSignUpViewModel';
import { useEmailSuggestions } from '@/viewmodels/shared/useEmailSuggestions';
import { memoryStorage } from '../test-support/memoryStorage';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (...args: unknown[]) => mockReplace(...args) } }));
jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('suggestEmailDomains', () => {
  it('offers every provider as soon as "@" follows a name', () => {
    expect(suggestEmailDomains('seif@')).toEqual([...EMAIL_DOMAINS]);
  });

  it('narrows live as the domain is typed', () => {
    expect(suggestEmailDomains('seif@g')).toEqual(['gmail.com']);
    expect(suggestEmailDomains('seif@h')).toEqual(['hotmail.com']);
    expect(suggestEmailDomains('seif@o')).toEqual(['outlook.com']);
    expect(suggestEmailDomains('seif@GMa')).toEqual(['gmail.com']);
    expect(suggestEmailDomains('seif@gx')).toEqual([]);
  });

  it('stays hidden before "@", without a name, with spaces or a second "@"', () => {
    expect(suggestEmailDomains('seif')).toEqual([]);
    expect(suggestEmailDomains('@g')).toEqual([]);
    expect(suggestEmailDomains('seif @g')).toEqual([]);
    expect(suggestEmailDomains('seif@g ')).toEqual([]);
    expect(suggestEmailDomains('seif@@g')).toEqual([]);
    expect(suggestEmailDomains('')).toEqual([]);
  });

  it('hides once the domain is complete', () => {
    expect(suggestEmailDomains('seif@gmail.com')).toEqual([]);
    expect(suggestEmailDomains('seif@Gmail.com')).toEqual([]);
  });

  it('completes the email with the chosen domain', () => {
    expect(completeEmail('seif@g', 'gmail.com')).toBe('seif@gmail.com');
    expect(completeEmail('seif@', 'icloud.com')).toBe('seif@icloud.com');
  });
});

describe('useEmailSuggestions', () => {
  it('shows domains only while the field has focus, and completes on choose', async () => {
    let email = 'seif@g';
    const setEmail = jest.fn((value: string) => {
      email = value;
    });
    const { result, rerender } = await renderHook(() => useEmailSuggestions(email, setEmail));
    expect(result.current.domains).toEqual([]);
    await act(() => result.current.onFocus());
    expect(result.current.domains).toEqual(['gmail.com']);
    await act(() => result.current.choose('gmail.com'));
    expect(setEmail).toHaveBeenCalledWith('seif@gmail.com');
    await rerender({});
    expect(result.current.domains).toEqual([]);
    await act(() => result.current.onBlur());
    email = 'nour@';
    await rerender({});
    expect(result.current.domains).toEqual([]);
  });
});

const NEW_USER: User = { id: 'u-new', name: 'Nour', email: 'nour@gmail.com' };

function signUpWrapper(signUp: AuthRepository['signUp']) {
  const auth = createDependencies().auth;
  auth.signUp = signUp;
  const dependencies = createDependencies({ storage: memoryStorage(), auth });
  const stores = createStores(dependencies);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(DependenciesProvider, { dependencies, stores }, children);
  return { wrapper, stores };
}

async function fillAndSubmit(vm: () => ReturnType<typeof useSignUpViewModel>) {
  await act(async () => {
    vm().setFirstName('Nour');
    vm().setLastName('Hassan');
    vm().setUsername('nour.h');
    vm().setGender('female');
    vm().setEmail(' nour@gmail.com ');
    vm().setPassword('secret123');
    vm().setConfirmPassword('secret123');
  });
  await act(async () => {
    vm().submit();
  });
}

describe('sign-up', () => {
  it('signs the new driver in and goes straight into the app', async () => {
    mockReplace.mockClear();
    const { wrapper, stores } = signUpWrapper(async () => NEW_USER);
    const { result } = await renderHook(() => useSignUpViewModel(), { wrapper });
    await fillAndSubmit(() => result.current);
    expect(stores.useSessionStore.getState().user).toEqual(NEW_USER);
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('sends the driver to sign in, email filled in, when no session came back', async () => {
    mockReplace.mockClear();
    const { wrapper, stores } = signUpWrapper(async () => null);
    const { result } = await renderHook(() => useSignUpViewModel(), { wrapper });
    await fillAndSubmit(() => result.current);
    expect(stores.useSessionStore.getState().user).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/sign-in',
      params: { email: 'nour@gmail.com', created: '1' },
    });
  });

  it('stays on the form with a friendly error when sign-up fails', async () => {
    mockReplace.mockClear();
    const { wrapper } = signUpWrapper(async () => {
      throw new Error('An account with this email already exists — sign in instead');
    });
    const { result } = await renderHook(() => useSignUpViewModel(), { wrapper });
    await fillAndSubmit(() => result.current);
    expect(result.current.formError).toBe('An account with this email already exists — sign in instead');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('opens sign-in with the email and a friendly note', async () => {
    const { wrapper } = signUpWrapper(async () => null);
    const { result } = await renderHook(() => useSignInViewModel({ email: 'nour@gmail.com', created: '1' }), { wrapper });
    expect(result.current.email).toBe('nour@gmail.com');
    expect(result.current.notice).toBe(ACCOUNT_CREATED_NOTICE);
    const plain = await renderHook(() => useSignInViewModel(), { wrapper });
    expect(plain.result.current).toMatchObject({ email: '', password: '', notice: null });
  });
});
