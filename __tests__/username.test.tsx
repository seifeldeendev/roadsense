import { act, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createElement, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { UsernameCheck } from '@/models/entities';
import type { AuthRepository } from '@/models/repositories';
import { createDependencies } from '@/models/di/dependencies';
import { DependenciesProvider } from '@/models/di/DependenciesProvider';
import {
  GENDER_REQUIRED_ERROR,
  isGender,
  MAX_USERNAME_SUGGESTIONS,
  normalizeUsername,
  pickUsernameSuggestions,
  USERNAME_CHARACTERS_ERROR,
  USERNAME_LONG_ERROR,
  USERNAME_REQUIRED_ERROR,
  USERNAME_SHORT_ERROR,
  USERNAME_TAKEN_ERROR,
  validateGender,
  validateUsername,
} from '@/models/logic/auth/username';
import { SupabaseAuthRepository } from '@/models/repositories/supabase/SupabaseAuthRepository';
import { createStores } from '@/models/stores/createStores';
import { USERNAME_CHECK_DEBOUNCE_MS, useUsernameAvailability } from '@/viewmodels/shared/useUsernameAvailability';
import { memoryStorage } from '../test-support/memoryStorage';

jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('username rules', () => {
  it('normalizes to what is saved: trimmed, no leading @, lowercase', () => {
    expect(normalizeUsername('  @Nour.Hassan ')).toBe('nour.hassan');
    expect(normalizeUsername('@@seif_1')).toBe('seif_1');
  });

  it('accepts 3–24 lowercase letters, digits, dots and underscores', () => {
    expect(validateUsername('nour.h_26')).toBeUndefined();
    expect(validateUsername('NOUR')).toBeUndefined();
    expect(validateUsername('abc')).toBeUndefined();
    expect(validateUsername('a'.repeat(24))).toBeUndefined();
  });

  it('explains what is wrong', () => {
    expect(validateUsername('   ')).toBe(USERNAME_REQUIRED_ERROR);
    expect(validateUsername('ab')).toBe(USERNAME_SHORT_ERROR);
    expect(validateUsername('a'.repeat(25))).toBe(USERNAME_LONG_ERROR);
    expect(validateUsername('nour hassan')).toBe(USERNAME_CHARACTERS_ERROR);
    expect(validateUsername('nour-h')).toBe(USERNAME_CHARACTERS_ERROR);
    expect(validateUsername('نور')).toBe(USERNAME_CHARACTERS_ERROR);
  });

  it('picks at most four valid, distinct suggestions other than the name tried', () => {
    expect(
      pickUsernameSuggestions(['seif', 'seif42', 'SEIF42', 'bad name', 7, 'seif_26', 'seif.eg', 'seif318', 'seif9'], 'Seif'),
    ).toEqual(['seif42', 'seif_26', 'seif.eg', 'seif318']);
    expect(pickUsernameSuggestions([], 'seif')).toEqual([]);
    expect(MAX_USERNAME_SUGGESTIONS).toBe(4);
  });
});

describe('gender rules', () => {
  it('requires male or female', () => {
    expect(validateGender('male')).toBeUndefined();
    expect(validateGender('female')).toBeUndefined();
    expect(validateGender(null)).toBe(GENDER_REQUIRED_ERROR);
    expect(validateGender(undefined)).toBe(GENDER_REQUIRED_ERROR);
    expect(isGender('other')).toBe(false);
  });
});

describe('SupabaseAuthRepository.checkUsername', () => {
  const repoAnswering = (answer: { data: unknown; error: unknown }) => {
    const rpc = jest.fn(async (_name: string, _args: unknown) => answer);
    return { rpc, repo: new SupabaseAuthRepository({ rpc } as unknown as SupabaseClient, async () => new ArrayBuffer(0)) };
  };

  it('asks check_username_availability and keeps only good suggestions', async () => {
    const { rpc, repo } = repoAnswering({
      data: { username: 'seif', valid: true, available: false, suggestions: ['seif42', 'seif42', 'bad one', 'seif.eg'] },
      error: null,
    });
    await expect(repo.checkUsername('Seif')).resolves.toEqual({
      username: 'seif',
      valid: true,
      available: false,
      suggestions: ['seif42', 'seif.eg'],
    });
    expect(rpc).toHaveBeenCalledWith('check_username_availability', { candidate: 'Seif' });
  });

  it('reports a free name with no suggestions', async () => {
    const { repo } = repoAnswering({ data: { username: 'nour.h', valid: true, available: true, suggestions: [] }, error: null });
    await expect(repo.checkUsername('nour.h')).resolves.toMatchObject({ available: true, suggestions: [] });
  });

  it('turns a failed check into a friendly message', async () => {
    const { repo } = repoAnswering({ data: null, error: { message: 'Network request failed' } });
    await expect(repo.checkUsername('nour')).rejects.toThrow(/No connection/);
  });
});

describe('useUsernameAvailability', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  function setup(check: (candidate: string) => Promise<UsernameCheck>) {
    const auth = createDependencies().auth;
    const checkUsername = jest.fn(check);
    auth.checkUsername = checkUsername as AuthRepository['checkUsername'];
    const dependencies = createDependencies({ auth, storage: memoryStorage() });
    const stores = createStores(dependencies);
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(DependenciesProvider, { dependencies, stores }, children);
    return { checkUsername, wrapper };
  }

  it('checks once typing pauses, then shows taken with suggestions', async () => {
    const { checkUsername, wrapper } = setup(async (candidate) => ({
      username: candidate,
      valid: true,
      available: false,
      suggestions: [`${candidate}42`, `${candidate}.eg`],
    }));
    let typed = 'sei';
    const { result, rerender } = await renderHook(() => useUsernameAvailability(typed), { wrapper });
    typed = 'seif';
    await rerender({});
    expect(result.current.status).toBe('checking');
    await act(() => jest.advanceTimersByTimeAsync(USERNAME_CHECK_DEBOUNCE_MS));
    // Only the last value typed was checked.
    expect(checkUsername).toHaveBeenCalledTimes(1);
    expect(checkUsername).toHaveBeenCalledWith('seif');
    expect(result.current).toEqual({ status: 'taken', message: USERNAME_TAKEN_ERROR, suggestions: ['seif42', 'seif.eg'] });
  });

  it('reports a free name, and a bad format without asking', async () => {
    const { checkUsername, wrapper } = setup(async (candidate) => ({ username: candidate, valid: true, available: true, suggestions: [] }));
    let typed = 'nour.h';
    const { result, rerender } = await renderHook(() => useUsernameAvailability(typed), { wrapper });
    await act(() => jest.advanceTimersByTimeAsync(USERNAME_CHECK_DEBOUNCE_MS));
    expect(result.current.status).toBe('available');

    typed = 'nour h';
    await rerender({});
    expect(result.current).toEqual({ status: 'invalid', message: USERNAME_CHARACTERS_ERROR, suggestions: [] });

    typed = '';
    await rerender({});
    await act(() => jest.advanceTimersByTimeAsync(USERNAME_CHECK_DEBOUNCE_MS));
    expect(result.current.status).toBe('idle');
    expect(checkUsername).toHaveBeenCalledTimes(1);
  });

  it('lets the driver carry on when the check cannot run', async () => {
    const { wrapper } = setup(() => Promise.reject(new Error('offline')));
    const { result } = await renderHook(() => useUsernameAvailability('nour.h'), { wrapper });
    await act(() => jest.advanceTimersByTimeAsync(USERNAME_CHECK_DEBOUNCE_MS));
    expect(result.current.status).toBe('unknown');
  });
});
