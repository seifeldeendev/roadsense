// The product events RoadSense reports (Google Analytics 4 names).
export type AnalyticsEvent =
  | 'sign_up'
  | 'login'
  | 'drive_start'
  | 'drive_stop'
  | 'hazard_report'
  | 'hazard_vote'
  | 'destination_search';

// Event parameters: short strings, numbers or flags. Never personal data.
export type AnalyticsParams = Record<string, string | number | boolean>;

// Records product usage. Fire-and-forget: never throws, never blocks the caller.
export interface Analytics {
  track(event: AnalyticsEvent, params?: AnalyticsParams): void;
}
