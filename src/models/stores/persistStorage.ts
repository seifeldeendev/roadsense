import { createJSONStorage } from 'zustand/middleware';
import type { KeyValueStorage } from '../repositories';

// The JSON layer persisted stores write through, over the storage they are given.
export function persistStorageFor(storage: KeyValueStorage) {
  return createJSONStorage(() => storage);
}
