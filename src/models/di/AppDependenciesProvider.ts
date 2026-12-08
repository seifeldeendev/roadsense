import { createElement, type ReactNode } from 'react';
import { DependenciesProvider } from './DependenciesProvider';
import { productionDependencies, productionStores } from './production';

// Hands the production dependencies and stores to everything below it. Kept
// apart from DependenciesProvider so importing useStores() does not build the
// production container (tests wire their own).
export function AppDependenciesProvider({ children }: { children: ReactNode }) {
  return createElement(DependenciesProvider, { dependencies: productionDependencies, stores: productionStores }, children);
}
