import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import type { Camera, Hazard, MapFrame } from '@/models/entities';
import { isHazardExpired } from '@/models/logic/hazards/isHazardExpired';
import { fitRouteRegion } from '@/models/logic/drive/fitRegion';
import { haversineDistanceM } from '@/models/logic/drive/geo';
import { boundsAround } from '@/models/logic/geo/bounds';
import { formatTimeAgo } from '@/viewmodels/shared/format';
import { useAsyncResult } from '@/viewmodels/shared/useAsyncResult';
import { useStores } from '@/models/di/DependenciesProvider';

const NEARBY_CAMERA_M = 300;

export type ReportFactRow = { label: string; value: string };

export type ReportDetailsViewModel = {
  isLoading: boolean;
  error: string | null;
  retry: () => void;
  notFound: boolean;
  hazard: Hazard | null;
  statusLabel: 'Active' | 'Expired';
  isExpired: boolean;
  facts: ReportFactRow[];
  confirmations: number;
  denials: number;
  mapFrame: MapFrame | null;
  hasVoted: boolean;
  // Why the last vote did not count (e.g. signed out, offline); null otherwise.
  voteError: string | null;
  onVote: (stillThere: boolean) => void;
  goBack: () => void;
};

function formatRemaining(iso: string, now: Date): string {
  const diffMs = new Date(iso).getTime() - now.getTime();
  if (diffMs <= 0) return 'Expired';
  const minutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `in ${minutes} min`;
  if (hours < 24) return `in ${hours} h ${String(minutes % 60).padStart(2, '0')} min`;
  const days = Math.floor(hours / 24);
  return `in ${days} d ${hours % 24} h`;
}

function locate(hazard: Hazard, cameras: Camera[]): string {
  let nearest: { roadName: string; distanceM: number } | null = null;
  for (const camera of cameras) {
    const distanceM = haversineDistanceM(hazard, camera);
    if (nearest === null || distanceM < nearest.distanceM) {
      nearest = { roadName: camera.roadName, distanceM };
    }
  }
  if (nearest !== null && nearest.distanceM <= NEARBY_CAMERA_M) {
    return nearest.roadName;
  }
  return `${hazard.lat.toFixed(4)}, ${hazard.lng.toFixed(4)}`;
}

export function useReportDetailsViewModel(id: string): ReportDetailsViewModel {
  const { useCameraStore, useHazardStore } = useStores();
  const hazards = useHazardStore((s) => s.hazards);
  const hazardsLoading = useHazardStore((s) => s.isLoading);
  const error = useHazardStore((s) => s.error);
  const load = useHazardStore((s) => s.load);
  const loadUnless = useHazardStore((s) => s.loadUnless);
  const vote = useHazardStore((s) => s.vote);
  const findInBounds = useCameraStore((s) => s.findInBounds);

  const [hasVoted, setHasVoted] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);

  useEffect(() => {
    void loadUnless((state) => state.hazards.length > 0 || state.isLoading);
  }, [loadUnless]);

  const hazard = useMemo<Hazard | null>(
    () => hazards.find((item) => item.id === id) ?? null,
    [hazards, id],
  );

  // Only cameras near the report can name its road. Keyed by id, so a vote
  // (which replaces the hazard object) does not look them up again.
  const nearby = useAsyncResult(hazard?.id ?? null, () =>
    hazard === null ? Promise.resolve([]) : findInBounds(boundsAround([hazard], NEARBY_CAMERA_M)).catch(() => []),
  );
  // The screen stays loading until the road name is known, as when every camera loaded with the hazards.
  const isLoading = hazardsLoading || nearby.pending;

  const isExpired = hazard !== null && isHazardExpired(hazard, new Date());

  const onVote = useCallback(
    (stillThere: boolean) => {
      if (hazard === null || hasVoted || isVoting) return;
      setIsVoting(true);
      setHasVoted(true);
      setVoteError(null);
      vote(hazard.id, stillThere)
        .catch((err: unknown) => {
          setHasVoted(false);
          setVoteError(err instanceof Error && err.message.length > 0 ? err.message : "Couldn't save your vote — try again");
        })
        .finally(() => setIsVoting(false));
    },
    [hazard, hasVoted, isVoting, vote],
  );

  const goBack = useCallback(() => router.back(), []);

  const facts = useMemo<ReportFactRow[]>(() => {
    if (hazard === null) return [];
    return [
      { label: 'Reported', value: formatTimeAgo(hazard.createdAt, new Date()) },
      {
        label: 'Expires',
        value: isExpired ? 'Expired' : formatRemaining(hazard.expiresAt, new Date()),
      },
      { label: 'Location', value: locate(hazard, nearby.value ?? []) },
      { label: 'Confirmations', value: String(hazard.confirmations) },
      { label: 'Denials', value: String(hazard.denials) },
    ];
  }, [hazard, isExpired, nearby.value]);

  return {
    isLoading,
    error,
    retry: load,
    notFound: !hazardsLoading && error === null && hazards.length > 0 && hazard === null,
    hazard,
    statusLabel: isExpired ? 'Expired' : 'Active',
    isExpired,
    facts,
    confirmations: hazard?.confirmations ?? 0,
    denials: hazard?.denials ?? 0,
    mapFrame: hazard === null ? null : fitRouteRegion([hazard]),
    hasVoted,
    voteError,
    onVote,
    goBack,
  };
}
