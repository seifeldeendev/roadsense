This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint, typecheck and tests before declaring any task done.

## Architecture: MVVM only

RoadSense uses one architectural pattern: **MVVM (Model–View–ViewModel)**. Do not introduce or describe any other pattern. Every file in `src/` belongs to one layer, and dependencies point one way: **View → ViewModel → Model**.

| Put it in | When the code… |
| --- | --- |
| `src/models/entities/` | is a plain data type shared across the app (`Camera`, `Trip`, `MapFrame` …) |
| `src/models/logic/` | is a pure business rule or calculation (no packages, no React) |
| `src/models/repositories/` | defines a data-source interface or implements one (SQLite/JSON radars, OSRM, Supabase, Photon place search, device GPS) |
| `src/models/services/` | wraps a device or platform API (GPS, speech, haptics, storage, app lifecycle, links, GA4 analytics) |
| `src/models/stores/` | holds app state in a Zustand store built from `Dependencies` |
| `src/models/utils/` | is a non-UI helper or constant |
| `src/models/di/` | wires dependencies and stores (`createDependencies`, the production instances, `useStores()`) |
| `src/viewmodels/<feature>/` | is a hook holding one screen's state, presentation logic and commands (`.ts`, no JSX) |
| `src/viewmodels/shared/` | is a hook or formatter several viewmodels share |
| `src/views/screens/<feature>/` | is a screen component |
| `src/views/components/` | is UI: `ui/` (design kit), `mapkit/` (map primitives), `navigation/`, or `<feature>/` components |
| `src/views/theme/` | is a design token, theme provider or map style |
| `__tests__/` | is a test (never colocate tests in `src/`); shared fakes go in `test-support/` or `__tests__/support/` — mock data, fake repositories and fake location sources never live in `src/` |

Rules, enforced by `eslint.config.js` and `__tests__/layerShape.test.ts`:

- Views import only views, viewmodels and entity **types** (`import type … from '@/models/entities'`). A View that needs data, a calculation or an action gets it from its ViewModel. Never import stores, repositories, services, logic or DI into a View.
- ViewModels import the Model and `viewmodels/shared`, never views and never another feature's viewmodels. They contain no JSX and no UI packages (apart from `router` from `expo-router` for navigation commands).
- The Model never imports viewmodels, views or `src/app`, and has no `.tsx` files or UI packages. `entities`, `logic` and `utils` import no packages at all. Stores get the outside world only through the `Dependencies` type.
- New data sources go behind a repository interface and are wired in `src/models/di/dependencies.ts`; tests pass fakes through `createDependencies({...})` and `DependenciesProvider`.
- Run `npm run typecheck`, `npm run lint` and `npm test` before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/`, which Expo Router requires; it is an entry-point folder, not an architectural layer. Every route file is one line that re-exports a screen: `export { default } from '@/views/screens/<feature>/<Name>Screen';`. `_layout.tsx` files only declare navigators and mount the root providers (`AppDependenciesProvider`); they call no ViewModel and hold no state.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
