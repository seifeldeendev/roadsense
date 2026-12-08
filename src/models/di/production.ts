import { createStores, type AppStores } from '../stores/createStores';
import { createDependencies, type Dependencies } from './dependencies';

// The composition root: the app's one set of production dependencies and the
// store instances built from them, created once when the app starts.
export const productionDependencies: Dependencies = createDependencies();
export const productionStores: AppStores = createStores(productionDependencies);

// Direct handles on the same store instances, for tests and the few callers
// that read a store outside a component (viewmodels use useStores()).
export const {
  useCameraStore,
  useDriveStore,
  useHazardStore,
  useNavigationStore,
  useRouteStore,
  useSessionStore,
  useSettingsStore,
  useThemeStore,
  useTripStore,
} = productionStores;
