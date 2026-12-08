import { describe, expect, it } from '@jest/globals';

// Rules about the shape of the MVVM layers that import lint cannot express
// (the import boundaries themselves are enforced in eslint.config.js): a .tsx
// file pulls in React through the JSX runtime without any import, a route file
// can hold logic while importing only what it may, and a stray folder would sit
// outside every layer rule.
const { MVVM_LAYERS, SRC_DIRS, MODEL_PARTS, sourceFiles, subfolders, readSource } =
  require('../test-support/sourceFiles') as {
    MVVM_LAYERS: string[];
    SRC_DIRS: string[];
    MODEL_PARTS: string[];
    sourceFiles: (dir: string) => string[];
    subfolders: (dir: string) => string[];
    readSource: (file: string) => string;
  };

// The one line a route file may be: the default export of a view screen.
const ROUTE_RE_EXPORT = /^export \{ default \} from '@\/views\/screens\/[a-z-]+\/[A-Za-z]+';$/;

const nonBlankLines = (file: string) =>
  readSource(file)
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');

describe('MVVM layer shape', () => {
  it('src holds only the Model, ViewModel and View layers plus Expo Router entry points', () => {
    expect(MVVM_LAYERS).toEqual(['models', 'viewmodels', 'views']);
    expect(subfolders('src')).toEqual([...SRC_DIRS].sort());
    expect(sourceFiles('src').filter((file) => file.split('/').length === 2)).toEqual([]);
  });

  it('the Model layer is made of its known parts', () => {
    expect(subfolders('src/models')).toEqual([...MODEL_PARTS].sort());
  });

  it('the View layer is screens, components and theme', () => {
    expect(subfolders('src/views')).toEqual(['components', 'screens', 'theme']);
  });

  it('src/models has no .tsx files (the Model renders nothing)', () => {
    const models = sourceFiles('src/models');
    expect(models.length).toBeGreaterThan(80);
    expect(models.filter((file) => file.endsWith('.tsx'))).toEqual([]);
  });

  it('src/viewmodels has no .tsx files (a ViewModel holds state, never JSX)', () => {
    const viewModels = sourceFiles('src/viewmodels');
    expect(viewModels.length).toBeGreaterThan(30);
    expect(viewModels.filter((file) => file.endsWith('.tsx'))).toEqual([]);
  });

  it('every screen view has a viewmodel slice of the same name', () => {
    const viewModelSlices = subfolders('src/viewmodels');
    expect(subfolders('src/views/screens').filter((slice) => !viewModelSlices.includes(slice))).toEqual([]);
  });

  it('every route file in src/app is a one-line re-export of a view screen', () => {
    const routes = sourceFiles('src/app').filter((file) => !file.endsWith('/_layout.tsx'));
    expect(routes.length).toBeGreaterThan(10);
    const notReExports = routes.filter((file) => {
      const lines = nonBlankLines(file);
      return lines.length !== 1 || !ROUTE_RE_EXPORT.test(lines[0]);
    });
    expect(notReExports).toEqual([]);
  });

  it('layouts in src/app hold no viewmodel state of their own', () => {
    const layouts = sourceFiles('src/app').filter((file) => file.endsWith('/_layout.tsx'));
    expect(layouts.length).toBeGreaterThan(3);
    expect(layouts.filter((file) => /\buse[A-Z]\w*ViewModel\b|\buseStores\b|\buseDependencies\b/.test(readSource(file)))).toEqual([]);
  });

  it('unit tests live in __tests__, not next to the source', () => {
    expect(sourceFiles('src').filter((file) => /\.test\.tsx?$/.test(file))).toEqual([]);
  });
});
