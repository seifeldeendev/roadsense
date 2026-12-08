// A store built with zustand's persist middleware, as far as hydration goes.
export type HydratingStore = {
  persist: {
    hasHydrated(): boolean;
    onFinishHydration(listener: () => void): () => void;
  };
};

// Resolves once the store has read its saved state back, so account data
// applied after it is not overwritten by the device's older copy.
export function whenHydrated(store: HydratingStore): Promise<void> {
  if (store.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = store.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}
