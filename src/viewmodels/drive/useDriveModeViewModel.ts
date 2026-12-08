import { useCallback, useEffect, useRef, useState } from 'react';
import type { HazardType, UpcomingAlert, SpeedStatus } from '@/models/entities';
import { DRIVE_LOOKUP_RADIUS_M } from '@/models/logic/cameras/cameraRadii';
import { driveCoverage } from '@/models/logic/cameras/workingSet';
import { alertFeedback } from '@/models/logic/drive/alertFeedback';
import { getSpeedStatus } from '@/models/logic/drive/getSpeedStatus';
import { driveLocationStatus, type LocationStatus } from '@/models/logic/drive/locationStatus';
import { buildTripFromDrive } from '@/models/logic/trips/buildTripFromDrive';
import type { Unsubscribe } from '@/models/repositories';
import { useDependencies, useStores } from '@/models/di/DependenciesProvider';
import { HAZARD_LABELS } from '@/viewmodels/shared/hazardLabels';
import { announce, clockHHMM, statusMessage, useTransientFeedback } from './driveModeHelpers';
import {
  createDrivePointHandler,
  createSpeedLimitLookup,
  currentDrivePosition,
} from './drivePointHandler';

// Shown when Drive is started without location access.
export const LOCATION_OFF_MESSAGE = 'Turn on location to start a drive';

const REPORT_TYPES: HazardType[] = ['accident', 'pothole', 'checkpoint', 'flooding'];

// The one driver-facing warning banner, shown (and, except while cameras are
// being fetched, spoken) whenever a drive could be missing alerts. Location
// problems come first: without a live position no alert can fire at all.
export const LOCATION_FAILED_MESSAGE = 'Location unavailable — no alerts';
export const WAITING_FOR_GPS_MESSAGE = 'Waiting for GPS — no alerts yet';
export const GPS_LOST_MESSAGE = 'GPS signal lost — alerts paused';
export const CAMERAS_UNAVAILABLE_MESSAGE = 'Camera alerts unavailable — retrying';
export const CAMERAS_LOADING_MESSAGE = 'Loading cameras near you…';

const LOCATION_WARNINGS: Record<Exclude<LocationStatus, 'live'>, string> = {
  failed: LOCATION_FAILED_MESSAGE,
  waiting: WAITING_FOR_GPS_MESSAGE,
  lost: GPS_LOST_MESSAGE,
};

export type DriveModeViewModel = {
  isLoading: boolean;
  error: string | null;
  retry: () => void;
  isDriving: boolean;
  // null while the position is not live, so a frozen reading is never shown as current.
  speedKmh: number | null;
  hasLimit: boolean;
  limitKmh: number;
  status: SpeedStatus;
  statusLabel: string;
  nextAlert: UpcomingAlert | null;
  reportTypes: HazardType[];
  feedback: string | null;
  // Set while a drive could be missing alerts: no live position, or no cameras
  // around the car (failed, timed out, or still being fetched).
  driverWarning: string | null;
  start: () => void;
  stop: () => void;
  onReport: (type: HazardType) => void;
};

export function useDriveModeViewModel(): DriveModeViewModel {
  const { useCameraStore, useDriveStore, useHazardStore, useSettingsStore, useTripStore } = useStores();
  const { location, analytics } = useDependencies();
  const hazardsLoading = useHazardStore((s) => s.isLoading);
  const prepareDrive = useCameraStore((s) => s.prepareDrive);
  // The Drive tab waits for the first working set once there is a position to
  // centre it on (before the first GPS fix the map shows the default area).
  const awaitingCameras = useCameraStore((s) => s.followed !== null && s.workingSet === null && !s.fetchFailed);
  const error = useHazardStore((s) => s.error);
  const load = useHazardStore((s) => s.load);
  const report = useHazardStore((s) => s.report);
  const isDriving = useDriveStore((s) => s.isDriving);
  // The car's last reading, or before it the drive's start.
  const carPosition = useDriveStore((s) => s.position ?? s.drivingFrom);
  const drivingSince = useDriveStore((s) => s.drivingSince);
  const lastReadingAt = useDriveStore((s) => s.lastReadingAt);
  const locationFailed = useDriveStore((s) => s.locationError !== null);
  const setLocationError = useDriveStore((s) => s.setLocationError);
  const coverage = useCameraStore((s) =>
    carPosition === null ? 'covered' : driveCoverage(s.workingSet, carPosition, s.fetchFailed, DRIVE_LOOKUP_RADIUS_M),
  );
  const speedKmhRaw = useDriveStore((s) => s.speedKmh);
  const limitKmhRaw = useDriveStore((s) => s.limitKmh);
  const startDrive = useDriveStore((s) => s.startDrive);
  const stopDrive = useDriveStore((s) => s.stopDrive);
  const recordTrip = useTripStore((s) => s.recordTrip);
  const currentLocation = useDriveStore((s) => s.currentLocation);
  const soundMode = useSettingsStore((s) => s.soundMode);
  const voiceEnabled = useSettingsStore((s) => s.voiceEnabled);
  const amberThresholdPct = useSettingsStore((s) => s.amberThresholdPct);
  const [nextAlert, setNextAlert] = useState<UpcomingAlert | null>(null);
  const [feedback, showFeedback] = useTransientFeedback();
  const unwatchRef = useRef<Unsubscribe | null>(null);
  // Start awaits the cameras around the start; a second tap meanwhile is ignored.
  const startingRef = useRef(false);

  useEffect(() => {
    void load();
    return () => {
      unwatchRef.current?.();
      unwatchRef.current = null;
    };
  }, [load]);

  // A feed that stops sends nothing, so staleness is checked on a clock while driving.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isDriving) return;
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, [isDriving]);
  const locationStatus: LocationStatus = isDriving
    ? driveLocationStatus(now, drivingSince ?? now, lastReadingAt, locationFailed)
    : 'live';
  const isLive = locationStatus === 'live';

  // Silent no-alerts is never an option: the driver is told when it happens.
  const driverWarning = !isDriving
    ? null
    : !isLive
      ? LOCATION_WARNINGS[locationStatus]
      : coverage === 'unavailable'
        ? CAMERAS_UNAVAILABLE_MESSAGE
        : coverage === 'refreshing'
          ? CAMERAS_LOADING_MESSAGE
          : null;
  const spokenWarning = driverWarning === CAMERAS_LOADING_MESSAGE ? null : driverWarning;
  useEffect(() => {
    if (spokenWarning !== null) announce(alertFeedback(soundMode, voiceEnabled, 'camera'), spokenWarning);
  }, [spokenWarning, soundMode, voiceEnabled]);

  const speedKmh = Math.round(speedKmhRaw);
  // Not live: no speed, limit or over-limit colour from a reading that may be minutes old.
  const status = isLive ? getSpeedStatus(speedKmh, limitKmhRaw, amberThresholdPct) : 'ok';

  const start = useCallback(() => {
    if (startingRef.current) return;
    startingRef.current = true;
    void (async () => {
      // Drives run on the phone's GPS only.
      if (!(await location.requestPermission())) {
        showFeedback(LOCATION_OFF_MESSAGE);
        return;
      }
      const source = location.device(createSpeedLimitLookup(useCameraStore));
      // The cameras around the start are fetched before the drive starts (an idle
      // set centred within the refetch distance is reused). A GPS drive with no fix
      // yet starts from its first reading. prepareDrive never waits past the query
      // timeout: on failure or timeout the drive still starts and the driver sees
      // driverWarning while retries continue.
      const startAt = currentLocation;
      if (startAt !== null) await prepareDrive(startAt);
      startDrive(startAt);
      analytics.track('drive_start', { had_fix: startAt !== null });
      unwatchRef.current = source.watch(
        createDrivePointHandler(
          { drive: useDriveStore, settings: useSettingsStore, hazards: useHazardStore, cameras: useCameraStore },
          setNextAlert,
        ),
        setLocationError,
      );
    })().finally(() => {
      startingRef.current = false;
    });
  }, [showFeedback, startDrive, location, analytics, useHazardStore, useCameraStore, useSettingsStore, useDriveStore, prepareDrive, currentLocation, setLocationError]);

  const stop = useCallback(() => {
    unwatchRef.current?.();
    unwatchRef.current = null;
    // The finished drive becomes a trip (a drive of a reading or two is not kept).
    const { tripPoints, tripAlerts, drivingSince: startedAt } = useDriveStore.getState();
    stopDrive();
    setNextAlert(null);
    const endedAt = Date.now();
    const trip = buildTripFromDrive({ points: tripPoints, alerts: tripAlerts, startedAt: startedAt ?? endedAt, endedAt });
    analytics.track('drive_stop', {
      duration_s: Math.round((endedAt - (startedAt ?? endedAt)) / 1000),
      distance_m: trip?.distanceM ?? 0,
      saved: trip !== null,
    });
    if (trip === null) return;
    recordTrip(trip)
      .then(() => showFeedback('Trip saved'))
      .catch((err: unknown) => {
        showFeedback(err instanceof Error && err.message.length > 0 ? err.message : "Couldn't save this trip — try again");
      });
  }, [stopDrive, recordTrip, showFeedback, useDriveStore, analytics]);

  const onReport = useCallback(
    (type: HazardType) => {
      const here = currentDrivePosition(useDriveStore);
      if (here === null) {
        showFeedback('Start a drive to report hazards');
        return;
      }
      report(type, here.position.lat, here.position.lng, here.heading)
        .then(() => {
          showFeedback(`${HAZARD_LABELS[type]} reported at ${clockHHMM(new Date())}`);
        })
        .catch((err: unknown) => {
          // Repository messages are written for drivers (e.g. "Sign in to report hazards").
          showFeedback(err instanceof Error && err.message.length > 0 ? err.message : "Couldn't send report — try again");
        });
    },
    [report, showFeedback, useDriveStore],
  );

  return {
    isLoading: hazardsLoading || awaitingCameras,
    error,
    retry: load,
    isDriving,
    speedKmh: isLive ? speedKmh : null,
    hasLimit: isDriving && isLive && limitKmhRaw > 0,
    limitKmh: limitKmhRaw,
    status,
    statusLabel: isLive ? statusMessage(status, speedKmh, limitKmhRaw) : 'Speed unknown',
    nextAlert,
    reportTypes: REPORT_TYPES,
    feedback,
    driverWarning,
    start,
    stop,
    onReport,
  };
}
