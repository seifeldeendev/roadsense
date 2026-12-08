import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import type { Hazard, UpcomingAlert } from '@/models/entities';
import { angleDiffDeg, bearingDeg, haversineDistanceM } from '@/models/logic/drive/geo';
import { formatDistance, formatTimeAgo } from '@/viewmodels/shared/format';
import { stopSpeaking } from '@/models/services/speech';
import { useStores } from '@/models/di/DependenciesProvider';

const AUTO_DISMISS_MS = 8000;
const BEHIND_THRESHOLD_DEG = 90;

export type AlertOverlayViewModel = {
  alert: UpcomingAlert | null;
  alertKind: 'camera' | 'hazard' | null;
  title: string;
  roadName: string | null;
  distanceLabel: string;
  cameraLimitKmh: number | null;
  // Share of the warning distance already covered, 0..1.
  progress: number;
  isOverCameraLimit: boolean;
  hazard: Hazard | null;
  reportedLine: string | null;
  hasVoted: boolean;
  // Why the last vote did not count (e.g. signed out, offline); null otherwise.
  voteError: string | null;
  onVote: (stillThere: boolean) => void;
  onDismiss: () => void;
};

export function useAlertOverlayViewModel(): AlertOverlayViewModel {
  const { useDriveStore, useHazardStore, useSettingsStore } = useStores();
  const activeAlert = useDriveStore((s) => s.activeAlert);
  const position = useDriveStore((s) => s.position);
  const heading = useDriveStore((s) => s.heading);
  const isDriving = useDriveStore((s) => s.isDriving);
  const speedKmh = useDriveStore((s) => s.speedKmh);
  const alertDistanceM = useSettingsStore((s) => s.alertDistanceM);
  const dismissAlert = useDriveStore((s) => s.dismissAlert);
  const hazards = useHazardStore((s) => s.hazards);
  const vote = useHazardStore((s) => s.vote);
  const [votedRefId, setVotedRefId] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasVoted = activeAlert !== null && votedRefId === activeAlert.refId;

  const hazard = useMemo<Hazard | null>(() => {
    if (activeAlert === null || activeAlert.kind !== 'hazard') return null;
    return hazards.find((h) => h.id === activeAlert.refId) ?? null;
  }, [activeAlert, hazards]);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimer.current !== null) {
      clearTimeout(dismissTimer.current);
      dismissTimer.current = null;
    }
  }, []);

  const onDismiss = useCallback(() => {
    clearDismissTimer();
    if (activeAlert !== null) {
      dismissAlert(activeAlert.refId);
    }
    stopSpeaking();
    router.back();
  }, [activeAlert, clearDismissTimer, dismissAlert]);

  useEffect(() => {
    if (activeAlert === null) return undefined;
    dismissTimer.current = setTimeout(() => {
      dismissTimer.current = null;
      onDismiss();
    }, AUTO_DISMISS_MS);
    return clearDismissTimer;
  }, [activeAlert, clearDismissTimer, onDismiss]);

  useEffect(() => {
    if (activeAlert === null || position === null || !isDriving) return;
    const target = activeAlert.camera ?? activeAlert.hazard;
    if (!target) return;
    if (angleDiffDeg(heading, bearingDeg(position, target)) > BEHIND_THRESHOLD_DEG) {
      onDismiss();
    }
  }, [activeAlert, heading, isDriving, onDismiss, position]);

  const onVote = useCallback(
    (stillThere: boolean) => {
      const alert = activeAlert;
      if (alert === null || hasVoted) return;
      setVoteError(null);
      vote(alert.refId, stillThere)
        .then(() => setVotedRefId(alert.refId))
        .catch((err: unknown) => {
          setVoteError(err instanceof Error && err.message.length > 0 ? err.message : "Couldn't save your vote — try again");
        });
    },
    [activeAlert, hasVoted, vote],
  );

  const distanceM = useMemo(() => {
    if (activeAlert === null) return 0;
    const target = activeAlert.camera ?? activeAlert.hazard;
    if (position !== null && target) {
      return haversineDistanceM(position, target);
    }
    return activeAlert.distanceM;
  }, [activeAlert, position]);

  const reportedLine = useMemo(() => {
    if (hazard === null) return null;
    const denials = hazard.denials === 1 ? 'denial' : 'denials';
    return `Reported ${formatTimeAgo(hazard.createdAt, new Date())} · ${hazard.confirmations} confirmations · ${hazard.denials} ${denials}`;
  }, [hazard]);

  return {
    alert: activeAlert,
    alertKind: activeAlert?.kind ?? null,
    title: activeAlert?.title ?? '',
    roadName: activeAlert?.roadName ?? null,
    distanceLabel: activeAlert === null ? '' : formatDistance(distanceM),
    cameraLimitKmh: activeAlert?.speedLimitKmh ?? null,
    progress: activeAlert === null ? 0 : Math.min(1, Math.max(0, 1 - distanceM / alertDistanceM)),
    isOverCameraLimit:
      activeAlert?.kind === 'camera' &&
      activeAlert.speedLimitKmh !== undefined &&
      speedKmh > activeAlert.speedLimitKmh,
    hazard,
    reportedLine,
    hasVoted,
    voteError,
    onVote,
    onDismiss,
  };
}
