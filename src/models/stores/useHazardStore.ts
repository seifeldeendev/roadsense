import { create } from 'zustand';
import type { Dependencies } from '../di/dependencies';
import type { Hazard, HazardType } from '../entities';

export interface HazardState {
  hazards: Hazard[];
  // A load has succeeded at least once (the list may still be empty).
  hasLoaded: boolean;
  isLoading: boolean;
  error: string | null;
  load(): Promise<void>;
  // Loads unless skip says the current state is good enough.
  loadUnless(skip: (state: HazardState) => boolean): Promise<void>;
  report(type: HazardType, lat: number, lng: number, heading: number): Promise<Hazard>;
  vote(id: string, stillThere: boolean): Promise<void>;
  withdrawVote(id: string): Promise<void>;
  // Forgets the reports (on sign-out: they belong to the signed-in session).
  clear(): void;
  getById(id: string): Hazard | undefined;
}

export function createHazardStore(deps: Pick<Dependencies, 'hazards'> & Partial<Pick<Dependencies, 'analytics'>>) {
  return create<HazardState>()((set, get) => ({
    hazards: [],
    hasLoaded: false,
    isLoading: false,
    error: null,
    load: async () => {
      set({ isLoading: true, error: null });
      try {
        const hazards = await deps.hazards.getActive();
        set({ hazards, hasLoaded: true, isLoading: false });
      } catch (err) {
        set({
          isLoading: false,
          error: err instanceof Error ? err.message : 'Failed to load hazards',
        });
      }
    },
    loadUnless: async (skip) => {
      if (!skip(get())) await get().load();
    },
    report: async (type, lat, lng, heading) => {
      const hazard = await deps.hazards.report({ type, lat, lng, heading });
      set((state) => ({ hazards: [...state.hazards, hazard] }));
      deps.analytics?.track('hazard_report', { hazard_type: type });
      return hazard;
    },
    vote: async (id, stillThere) => {
      const updated = await deps.hazards.vote(id, stillThere);
      deps.analytics?.track('hazard_vote', { still_there: stillThere, hazard_type: updated.type });
      set((state) => ({
        hazards: state.hazards.map((h) => (h.id === updated.id ? updated : h)),
      }));
    },
    withdrawVote: async (id) => {
      const updated = await deps.hazards.withdrawVote(id);
      set((state) => ({
        hazards: state.hazards.map((h) => (h.id === updated.id ? updated : h)),
      }));
    },
    clear: () => set({ hazards: [], hasLoaded: false, isLoading: false, error: null }),
    getById: (id) => get().hazards.find((h) => h.id === id),
  }));
}
