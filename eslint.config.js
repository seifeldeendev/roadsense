// https://docs.expo.dev/guides/using-eslint/
const fs = require('fs');
const path = require('path');
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// RoadSense follows MVVM (Model–View–ViewModel). Dependencies point one way:
//
//   src/app (Expo Router entry points) -> View -> ViewModel -> Model
//
// - src/models      Model: entities, business logic, repositories, services,
//                   stores, utilities and the dependency container. No UI.
// - src/viewmodels  ViewModel: hooks holding screen state, presentation logic
//                   and commands. No JSX, no views.
// - src/views       View: screens, components and theme. Declarative UI only;
//                   it talks to the Model through viewmodels alone.
// - src/app         Expo Router's file-based routes: thin wrappers that render
//                   views, plus layouts that mount navigators and providers.
//
// Each zone forbids `target` from importing anything under `from` (./src)
// apart from `except` (paths relative to ./src). Entity types are the shared
// vocabulary; layers that may use nothing else from the Model are held to
// `import type` below, since this rule cannot tell type imports from values.

const featureSlices = (dir) =>
  fs
    .readdirSync(path.join(__dirname, dir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

const zone = (target, except, message) => ({ target, from: './src', except, message });

// Shared view building blocks every screen may use.
const sharedViews = ['./views/components/ui', './views/components/mapkit', './views/components/navigation', './views/theme'];

const mvvmZones = [
  // ---- The three layers --------------------------------------------------
  zone('./src/models', ['./models'], 'Model (src/models) must not import viewmodels, views or app.'),
  zone(
    './src/viewmodels',
    ['./viewmodels', './models'],
    'ViewModels (src/viewmodels) may import only other viewmodels and the Model; never views or app.',
  ),
  zone(
    './src/views',
    ['./views', './viewmodels', './models/entities'],
    'Views (src/views) may import only views, viewmodels and entity types; reach the Model through a viewmodel.',
  ),

  // ---- Inside the Model --------------------------------------------------
  zone('./src/models/entities', ['./models/entities'], 'Entities are plain types and import nothing but entities.'),
  zone(
    './src/models/logic',
    ['./models/logic', './models/entities', './models/utils'],
    'Business logic is pure: it may import only logic, entities and utils.',
  ),
  zone('./src/models/utils', ['./models/utils', './models/entities'], 'Model utils may import only entities.'),
  zone(
    './src/models/services',
    ['./models/services', './models/utils', './models/entities', './models/repositories'],
    'Services wrap device APIs and may import only entities, repository interfaces and utils.',
  ),
  zone(
    './src/models/repositories',
    ['./models/repositories', './models/entities', './models/logic', './models/services', './models/utils'],
    'Repositories may import only entities, logic, services and utils.',
  ),
  zone(
    './src/models/stores',
    ['./models/stores', './models/entities', './models/logic', './models/repositories', './models/utils', './models/di/dependencies.ts'],
    'Stores may import only entities, logic, repository interfaces, utils and the Dependencies type.',
  ),

  // ---- Feature slices: one feature never reaches into another -------------
  ...featureSlices('src/viewmodels')
    .filter((slice) => slice !== 'shared')
    .map((slice) => ({
      target: `./src/viewmodels/${slice}`,
      from: './src/viewmodels',
      except: [`./${slice}`, './shared'],
      message: 'A viewmodel slice may import only itself and viewmodels/shared.',
    })),
  ...featureSlices('src/views/screens').map((slice) =>
    zone(
      `./src/views/screens/${slice}`,
      [`./views/screens/${slice}`, `./views/components/${slice}`, ...sharedViews, `./viewmodels/${slice}`, './viewmodels/shared', './models/entities'],
      `Screens in views/screens/${slice} may use their own components, the shared views and viewmodels/${slice}.`,
    ),
  ),
  ...featureSlices('src/views/components')
    .filter((slice) => !sharedViews.includes(`./views/components/${slice}`))
    .map((slice) =>
      zone(
        `./src/views/components/${slice}`,
        [`./views/components/${slice}`, ...sharedViews, `./viewmodels/${slice}`, './viewmodels/shared', './models/entities'],
        `Components in views/components/${slice} may use the shared views and viewmodels/${slice}.`,
      ),
    ),
];

// Route files: only a re-export of a screen (see __tests__/layerShape.test.ts).
const routeZone = zone('./src/app', ['./app', './views/screens'], 'Route files in src/app only re-export a view screen.');

// Layouts mount navigators, views and the root dependency provider; state that
// decides what to render belongs in a viewmodel, read by a view.
const layoutZone = zone(
  './src/app',
  ['./app', './views', './models/di/AppDependenciesProvider.ts'],
  'Layouts may mount navigators, views and the AppDependenciesProvider only.',
);

// App lifecycle events reach the app through Dependencies (AppLifecycle); only
// the service behind it touches AppState.
const APP_STATE_IMPORT = {
  name: 'react-native',
  importNames: ['AppState'],
  message: 'Use AppLifecycle from Dependencies; only src/models/services/appLifecycle.ts reads AppState.',
};

// Relative or aliased imports of the Model's entities.
const ENTITIES_IMPORT = '^(@/models|(\\.\\./)+models)/entities(/|$)';

// Packages that render or navigate: the View's business, never the Model's.
const UI_PACKAGES = [
  'react-native$',
  'react-native-(?!get-random-values)',
  'expo-router',
  'expo-(image$|blur|glass-effect|status-bar|splash-screen|symbols|font|system-ui|linear-gradient)',
  '@expo/(ui|vector-icons)',
  '@expo-google-fonts/',
  '@vis\\.gl/',
  'nativewind',
];

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'import/no-restricted-paths': ['error', { zones: [...mvvmZones, routeZone] }],
    },
  },
  {
    files: ['src/app/**/_layout.tsx'],
    rules: {
      'import/no-restricted-paths': ['error', { zones: [...mvvmZones, layoutZone] }],
    },
  },
  {
    // The View sees the Model's entities as types only: values (data, logic,
    // stores) arrive through a viewmodel.
    files: ['src/views/**/*.{ts,tsx}', 'src/app/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: ENTITIES_IMPORT,
              allowTypeImports: true,
              message: 'Views may import only entity types from the Model; use `import type`.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/models/services/appLifecycle.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [APP_STATE_IMPORT] }],
    },
  },
  {
    // ViewModels hold state and commands for a view; they never render. The
    // only navigation package they may use is expo-router's imperative router.
    files: ['src/viewmodels/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [APP_STATE_IMPORT],
          patterns: [
            {
              regex: `^(?!expo-router$)(${UI_PACKAGES.join('|')})`,
              message: 'ViewModels hold no UI: no React Native components, icons, styling or layout packages.',
            },
          ],
        },
      ],
    },
  },
  {
    // The Model has no UI at all. Services are the one place that may wrap a
    // react-native device API (AppState); nothing in the Model renders.
    files: ['src/models/**/*.{ts,tsx}'],
    ignores: ['src/models/services/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [APP_STATE_IMPORT],
          patterns: [
            {
              regex: `^(${UI_PACKAGES.join('|')})`,
              message: 'The Model (src/models) has no UI: no React Native, router, icon or styling packages.',
            },
          ],
        },
      ],
    },
  },
  {
    // Entities, business logic and utils are pure TypeScript: they import
    // nothing but the Model's own pure parts. An allowlist, because a list of
    // banned packages cannot anticipate the next one. Relative imports that
    // leave these folders are the layer zones' job above.
    files: ['src/models/{entities,logic,utils}/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\.\\.?/|@/models/(entities|logic|utils)(/|$))',
              message: 'Entities, logic and utils are pure TypeScript: no packages, no Node built-ins, no other layer.',
            },
          ],
        },
      ],
    },
  },
  {
    // Stores take the outside world through the Dependencies type; building
    // production dependencies is the composition root's job (src/models/di).
    // Packages are an allowlist: state (zustand) and nothing else. Platform code
    // reaches stores only through Dependencies (location, lifecycle, storage).
    files: ['src/models/stores/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['../di/production', '@/models/di/production'].map((name) => ({
            name,
            message: 'Stores receive Dependencies; only the composition root (models/di) builds them.',
          })),
          patterns: [
            {
              regex: '^(?!\\.\\.?/|@/models/(entities|logic|repositories|stores|utils)(/|$)|@/models/di/dependencies$|zustand(/middleware)?$)',
              message: 'src/models/stores may use only zustand; platform code comes in through Dependencies.',
            },
          ],
        },
      ],
    },
  },
  {
    // Node-run files: configs, scripts and Jest support.
    files: ['*.config.js', 'scripts/**/*.{js,mjs}', 'test-support/**/*.js', 'silenceKnownWarnings.js'],
    languageOptions: {
      globals: { __dirname: 'readonly', __filename: 'readonly', require: 'readonly', module: 'writable', process: 'readonly', jest: 'readonly' },
    },
  },
]);
