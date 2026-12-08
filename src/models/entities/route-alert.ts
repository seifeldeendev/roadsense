import type { AlertKind, CameraType, HazardType } from './hazard-type';

// A camera or hazard found along a planned route, measured from its start.
export type RouteAlert = {
  kind: AlertKind;
  refId: string;
  title: string;
  distanceAlongM: number;
  distanceFromRouteM: number;
  speedLimitKmh?: number;
  hazardType?: HazardType;
  featureType?: CameraType;
};
