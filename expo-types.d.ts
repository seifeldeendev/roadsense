// Expo's ambient types (Node globals for config and test files, *.css and asset
// imports). Expo also writes this reference into expo-env.d.ts when the dev
// server starts, but that file is git-ignored, so a fresh clone (CI, a teammate)
// would not typecheck without this committed copy.
/// <reference types="expo/types" />
