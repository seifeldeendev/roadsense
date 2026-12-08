// Lists and reads source files for tests that check the shape of the MVVM
// layers, which import rules cannot see (folders, file extensions, what a file
// contains).
const { readdirSync, readFileSync } = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// src/ holds the three MVVM layers plus Expo Router's entry points.
const MVVM_LAYERS = ['models', 'viewmodels', 'views'];
const SRC_DIRS = ['app', ...MVVM_LAYERS];

// The parts of the Model layer (src/models).
const MODEL_PARTS = ['di', 'entities', 'logic', 'repositories', 'services', 'stores', 'utils'];

// Every file under `dir` (relative to the repo root), as repo-relative paths with forward slashes.
function sourceFiles(dir) {
  return readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

// The folders directly inside `dir` (relative to the repo root), sorted.
function subfolders(dir) {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function readSource(file) {
  return readFileSync(path.join(ROOT, file), 'utf8');
}

module.exports = { MVVM_LAYERS, SRC_DIRS, MODEL_PARTS, sourceFiles, subfolders, readSource };
