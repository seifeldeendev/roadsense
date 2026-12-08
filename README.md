# RoadSense

RoadSense is an Expo / React Native driving companion for Egypt. It warns drivers about the speed cameras, police posts, speed bumps and community-reported hazards (accidents, potholes, checkpoints, flooding) ahead of them, compares their live GPS speed with the road's limit, plans routes with the alerts along the way, and records every drive for later replay and weekly statistics.

**Architecture: RoadSense uses one architectural pattern, MVVM (Model–View–ViewModel), in its code, its folder layout and its documentation.**

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

   From the output you can open the app in a [development build](https://docs.expo.dev/develop/development-builds/introduction/), an [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/), an [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/) or [Expo Go](https://expo.dev/go).

| Command | What it does |
| --- | --- |
| `npm start` | Start the Expo dev server |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `npm run lint` | ESLint, including the MVVM boundary rules |
| `npm test` | Jest unit, viewmodel, screen and architecture tests |
| `npm run build:radars` | Rebuild the bundled SQLite radar database |

## Architecture: MVVM

RoadSense is organised as **Model–View–ViewModel**. Every source file belongs to exactly one of the three layers, and dependencies point one way only:

```
View  ──►  ViewModel  ──►  Model
```

A View renders what its ViewModel exposes and calls the ViewModel's commands. A ViewModel reads and changes the Model. The Model knows nothing about either of them.

### Folder structure

```
src/
├── app/                 Expo Router entry points (required by Expo Router; not a layer)
│   ├── _layout.tsx      Root layout: loads fonts, mounts AppDependenciesProvider and the RootNavigator view
│   ├── (tabs)/          Tab navigator layout + one-line routes: drive, map, trips, stats, account
│   ├── (auth)/ …        One-line routes, e.g. export { default } from '@/views/screens/auth/SignInScreen'
│   └── …
│
├── models/              MODEL: data, business rules and state. No UI.
│   ├── di/              Dependency container: Dependencies type, createDependencies(), the production
│   │                    instances (composition root) and DependenciesProvider / useStores()
│   ├── entities/        Plain types: Camera, Hazard, Trip, TripPoint, Settings, RouteAlert, MapFrame …
│   ├── logic/           Pure business rules: speed status, speed alarm, upcoming alerts, alerts along a
│   │                    route, camera working set, trip analytics, auth/profile validation …
│   ├── repositories/    Repository interfaces + implementations: radars (SQLite native / JSON web),
│   │                    osrm (road routing), location (GPS / demo drive), mock (auth, hazards, trips)
│   ├── services/        Device APIs: gps, geocoding, speech, haptics, imagePicker, keyValueStorage, appLifecycle
│   ├── stores/          Zustand stores holding app state, built from Dependencies by createStores()
│   └── utils/           Non-UI helpers: default settings and option lists, withTimeout
│
├── viewmodels/          VIEWMODEL: one custom hook per screen/feature. State, presentation logic, commands.
│   ├── auth/            useSignInViewModel, useSignUpViewModel, useSocialAuthViewModel, useSessionGateViewModel
│   ├── drive/           useDriveModeViewModel, useDriveMapViewModel, useTripPlannerViewModel, drivePointHandler …
│   ├── map/             useLiveMapViewModel, useReportDetailsViewModel, useRoutePreviewViewModel
│   ├── onboarding/      useOnboardingViewModel
│   ├── settings/        useAccountViewModel, useAppSettingsViewModel, useProfileViewModel
│   ├── trips/           useTripHistoryViewModel, useTripDetailsViewModel, useStatsReplayViewModel
│   └── shared/          Hooks and formatters shared by viewmodels: cameraHooks, useAsyncResult, format …
│
└── views/               VIEW: declarative UI only.
    ├── screens/         One folder per feature: auth, drive, map, onboarding, settings, trips
    ├── components/      ui (design-system kit), mapkit (map primitives), navigation (RootNavigator, tab
    │                    bar), and one folder of feature components per screen folder
    └── theme/           Design tokens (DESIGN.md), ThemeProvider, useTheme, map styles
```

`src/app/` exists because Expo Router builds navigation from the files in that folder. It is **not a fourth architectural layer**. Every route file is a single line that re-exports a screen from `src/views/screens/`. The `_layout.tsx` files only declare navigators and mount the root providers. They hold no state and call no ViewModel.

All tests live in `__tests__/`, with shared fakes and helpers in `test-support/`.

### The dependency rule

| Layer | May import | Must not import |
| --- | --- | --- |
| **Model** `src/models/**` | other Model code; non-UI packages (zustand, expo-sqlite, expo-location …) | `src/viewmodels`, `src/views`, `src/app`; React Native UI, router, icon or styling packages |
| **ViewModel** `src/viewmodels/**` | the Model; `viewmodels/shared`; its own feature slice; `expo-router`'s `router` | `src/views`, `src/app`, other feature slices; any JSX (`.ts` files only) |
| **View** `src/views/**` | other views; viewmodels; **entity types** (`import type` from `src/models/entities`) | stores, repositories, services, logic, DI or any other Model value |
| **Routes** `src/app/**` | a screen from `src/views/screens` (layouts: views and `AppDependenciesProvider`) | viewmodels, stores, logic |

Inside the Model, `entities`, `logic` and `utils` are pure TypeScript with no packages at all. Stores receive the outside world only through the `Dependencies` interface, and only `models/di` builds the production instances.

**Why `di/` sits in the Model.** The dependency container decides which repositories, services and stores the app runs on, so it belongs to the Model. It imports nothing from React Native and renders no UI. From React it uses only the context primitives (`createContext`, `useContext`, `useState`, `createElement`), so that ViewModels can call `useStores()` / `useDependencies()` and tests can swap in fakes through `DependenciesProvider`. The files are `.ts`, with no JSX, and `layerShape.test.ts` keeps it that way.

### How a screen works, end to end (Drive Mode)

1. **Model:** `ExpoLocationSource` (in `models/repositories/location`) emits a `TripPoint` from the phone's GPS. Logic in `models/logic/drive` decides the speed status, the upcoming alerts and whether the speed alarm fires. `useDriveStore` holds the drive's state.
2. **ViewModel:** `useDriveModeViewModel` starts and stops the drive. `drivePointHandler` feeds each GPS point through the logic and triggers voice and haptic feedback through `models/services/speech` and `haptics`. The hook exposes `speedKmh`, `status` (ok / near / over), `nextAlert`, `driverWarning` and commands such as `start()`, `stop()` and `onReport(type)`.
3. **View:** `DriveModeScreen` renders `SpeedReadout`, `DriveMap` and `DriveTopOverlay` from those values and wires buttons to the commands. It never touches the GPS, a store or a repository.

### Why MVVM was chosen

RoadSense is a real-time, sensor-driven app. A screen like Drive Mode receives GPS fixes every second, re-evaluates speed limits and alerts, and fires voice and haptic warnings while a map redraws. The architecture has to keep that complexity out of the UI, keep it testable without a phone in a car, and let data sources change. MVVM delivers all of this, and the alternatives we weighed did not fit as well.

#### 1. Strict separation of concerns

Each layer has one job:

- The **Model** owns the data and the business rules: the Egyptian radar database, hazard expiry, OSRM routing, the speed-alarm rule, trip statistics.
- The **ViewModel** turns that into the state one screen needs: "120 km/h, over the limit, camera in 300 m". It also exposes the commands that screen can run.
- The **View** only draws.

The `View → ViewModel → Model` rule means a change in one layer stops at the next one. Redesigning `SpeedReadout` cannot break the speed-status rule, and changing how hazards expire cannot break a screen's layout.

#### 2. A natural fit for React Native and hooks, unlike MVC or MVP

In React, a custom hook already is a ViewModel. `useDriveModeViewModel()` holds state, derives values with `useMemo`, exposes commands with `useCallback`, and React re-renders the View whenever that state changes. Binding is declarative, so we write no observer or binding code.

- **MVC** has no natural home in React Native. The "controller" ends up inside the component, which becomes a *Massive View Controller* that fetches data, applies business rules and renders all at once. Nothing can be tested without rendering it.
- **MVP** makes the Presenter push updates into the View through an explicit View interface (`showSpeed()`, `showAlert()` …). That two-way contract is boilerplate React does not need, and it fights React's one-way, state-driven rendering.
- **MVVM** keeps data flowing one way: the ViewModel exposes state and the View subscribes to it. This is exactly how React already works.

#### 3. Safe handling of high-frequency real-time streams

Drive Mode processes a continuous stream: live GPS fixes, the current speed-limit status, upcoming Egyptian radar and hazard alerts, and voice and haptic triggers.

- In RoadSense this stream never runs through UI components. The location source lives in the Model, and `drivePointHandler` (ViewModel) reads the latest store state for each point instead of the values captured at render time. Speech and haptics are called from the ViewModel through Model services.
- A drive keeps running correctly while screens mount, unmount or re-render, and a slow map redraw cannot delay a speed-camera warning.
- The View only receives the few values it draws, so React re-renders what changed rather than the whole screen on every GPS tick.

#### 4. Independent unit testability

Every layer can be tested in Jest without native map rendering or physical GPS hardware:

- **Model logic** is pure TypeScript and is tested directly: the radar working set (`workingSetCoverage`), alerts along a route (`getAlertsAlongRoute`), speed status and the speed alarm (`getSpeedStatus`, `speedAlarm`), and trip analytics (`buildSpeedSegments`, `weeklyStats`, `groupTripsByDay`).
- **Repositories** are tested on their own, for example `OsrmRouteRepository` falling back to mock routes when OSRM is unreachable.
- **ViewModels** run through `renderHook` inside a `DependenciesProvider` built from fakes, such as a fake camera repository, an in-memory key-value store or a scripted location source (`viewModels.test.tsx`, `dependencySeam.test.tsx`). A test can drive a demo trip point by point and assert the speed and alerts the ViewModel exposes.
- **Views** are tested with the map mocked, because all their behaviour comes from their ViewModel.

#### 5. Maintainability and swappable data sources

All data sources sit behind repository interfaces in `src/models/repositories`, and `src/models/di` wires them together in one place:

- **Radars:** native builds read a prebuilt SQLite database (`SqliteRadarCameraRepository`), while the web build reads a bundled JSON export (`JsonRadarCameraRepository`). Metro picks one through `index.ts` / `index.web.ts`.
- **Routes:** `OsrmRouteRepository` asks OSRM for real roads and falls back to the mock routes.
- **Location:** the phone's GPS or the demo drive.

Switching any of these only touches `src/models/`. The ViewModels and Views do not change. Visual work is the reverse: a new theme or a redesigned component stays inside `src/views/`.

#### 6. Automated boundary enforcement

The architecture is checked by tooling, not just described here:

- **`eslint.config.js`** encodes the dependency rule as `import/no-restricted-paths` zones. Views cannot import stores, repositories, services or logic. ViewModels cannot import views. The Model cannot import either. Feature slices cannot reach into each other.
- **Package rules:** the Model and ViewModels may not import UI packages, and Views may import entities only with `import type`.
- **`__tests__/layerShape.test.ts`** checks what lint cannot: `src/` contains only `app`, `models`, `viewmodels` and `views`; the Model and ViewModels contain no `.tsx` files (so no JSX); every route file is a one-line screen re-export; layouts call no ViewModel; and tests live in `__tests__/`.

A change that breaks MVVM fails `npm run lint` or `npm test` before it can be merged.

## Learn more

- [Expo documentation](https://docs.expo.dev/)
- [Expo Router: file-based routing](https://docs.expo.dev/router/introduction)
- Visual design system: [DESIGN.md](DESIGN.md)
