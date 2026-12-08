jest.mock('../src/models/repositories/radars/openRadarDatabase', () => require('./nodeRadarDatabase'));
// Tests never reach the live Supabase project, whatever the developer's .env holds.
jest.mock('../src/models/services/supabase', () => ({ getSupabaseClient: () => null }));
// With no Supabase client the app has no account data at all, so Jest supplies
// the in-memory fakes from __tests__/support as createDependencies' defaults.
// A test's own overrides still win.
jest.mock('../src/models/di/dependencies', () => {
  const actual = jest.requireActual('../src/models/di/dependencies');
  const { inMemoryRepositories } = require('../__tests__/support/inMemoryDependencies');
  return {
    ...actual,
    createDependencies: (overrides = {}) => actual.createDependencies({ ...inMemoryRepositories(), ...overrides }),
  };
});
