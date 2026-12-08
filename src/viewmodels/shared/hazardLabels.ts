import type { HazardKind } from '@/models/entities';

// Display names for every kind of alert. They are presentation data, so they
// live with the viewmodels; the theme pairs them with icons for the views.
export const HAZARD_LABELS: Record<HazardKind, string> = {
  camera: 'Camera',
  police: 'Police',
  bump: 'Speed bump',
  accident: 'Accident',
  pothole: 'Pothole',
  checkpoint: 'Checkpoint',
  flooding: 'Flooding',
};
