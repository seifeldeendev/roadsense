import { create } from 'zustand';
import type { AlertEvent, LatLng, TripPoint, UpcomingAlert } from '../entities';

// The most readings one drive keeps for its trip (about 5.5 hours at one a second).
export const MAX_TRIP_POINTS = 20_000;

export interface DriveState {
  isDriving: boolean;
  position: LatLng | null;
  speedKmh: number;
  limitKmh: number;
  heading: number;
  activeAlert: UpcomingAlert | null;
  dismissedAlertIds: string[];
  overLimitCount: number;
  // Last known real position, also available before a drive starts.
  currentLocation: LatLng | null;
  // When the drive started and when its last reading arrived (ms since epoch,
  // the phone's clock), so a feed that stops can be told apart from a live one.
  drivingSince: number | null;
  lastReadingAt: number | null;
  // Where the drive started, when known: stands in for the car until its first reading.
  drivingFrom: LatLng | null;
  // The location source reported that it failed; null while it works.
  locationError: string | null;
  // The current (or last) drive's readings and the alerts that fired, kept until
  // the next drive starts so the finished drive can be saved as a trip.
  tripPoints: TripPoint[];
  tripAlerts: AlertEvent[];
  setLocationError(reason: string | null): void;
  setCurrentLocation(location: LatLng | null): void;
  startDrive(from?: LatLng | null): void;
  stopDrive(): void;
  pushPoint(p: TripPoint): void;
  setActiveAlert(a: UpcomingAlert | null): void;
  dismissAlert(id: string): void;
}

export function createDriveStore() {
  return create<DriveState>()((set) => ({
    isDriving: false,
    position: null,
    speedKmh: 0,
    limitKmh: 0,
    heading: 0,
    activeAlert: null,
    dismissedAlertIds: [],
    overLimitCount: 0,
    currentLocation: null,
    drivingSince: null,
    lastReadingAt: null,
    drivingFrom: null,
    locationError: null,
    tripPoints: [],
    tripAlerts: [],
    setLocationError: (locationError) => set({ locationError }),
    setCurrentLocation: (currentLocation) => set({ currentLocation }),
    startDrive: (from = null) =>
      set({
        isDriving: true,
        drivingSince: Date.now(),
        lastReadingAt: null,
        drivingFrom: from,
        locationError: null,
        position: null,
        speedKmh: 0,
        limitKmh: 0,
        heading: 0,
        activeAlert: null,
        dismissedAlertIds: [],
        overLimitCount: 0,
        tripPoints: [],
        tripAlerts: [],
      }),
    stopDrive: () => set({ isDriving: false, activeAlert: null, drivingSince: null, lastReadingAt: null, locationError: null }),
    pushPoint: (p) =>
      set((state) => ({
        position: { lat: p.lat, lng: p.lng },
        lastReadingAt: Date.now(),
        currentLocation: { lat: p.lat, lng: p.lng },
        speedKmh: p.speedKmh,
        limitKmh: p.limitKmh,
        heading: p.heading,
        overLimitCount:
          p.limitKmh > 0 && p.speedKmh > p.limitKmh ? state.overLimitCount + 1 : state.overLimitCount,
        tripPoints:
          state.isDriving && state.tripPoints.length < MAX_TRIP_POINTS ? [...state.tripPoints, p] : state.tripPoints,
      })),
    // An alert raised during a drive is recorded for the trip, timed by the
    // time of the drive's latest reading.
    setActiveAlert: (activeAlert) =>
      set((state) => {
        if (activeAlert === null || !state.isDriving || state.activeAlert?.refId === activeAlert.refId) {
          return { activeAlert };
        }
        const event: AlertEvent = {
          ts: state.tripPoints[state.tripPoints.length - 1]?.ts ?? Date.now(),
          kind: activeAlert.kind,
          refId: activeAlert.refId,
          distanceM: Math.max(0, Math.round(activeAlert.distanceM)),
        };
        return { activeAlert, tripAlerts: [...state.tripAlerts, event] };
      }),
    dismissAlert: (id) =>
      set((state) => ({
        activeAlert: state.activeAlert?.refId === id ? null : state.activeAlert,
        dismissedAlertIds: state.dismissedAlertIds.includes(id)
          ? state.dismissedAlertIds
          : [...state.dismissedAlertIds, id],
      })),
  }));
}
