import { createContext, createElement, useContext, useState, type ReactNode } from 'react';
import { createStores, type AppStores } from '../stores/createStores';
import type { Dependencies } from './dependencies';

// The dependency container: the outside world (Dependencies) and the stores
// built from it, handed down through React context so viewmodels can reach the
// Model without importing concrete repositories or services.
type Container = { dependencies: Dependencies; stores: AppStores };

const DependenciesContext = createContext<Container | null>(null);

type Props = {
  dependencies: Dependencies;
  // Stores already built from these dependencies (the app's); built fresh when omitted.
  stores?: AppStores;
  children?: ReactNode;
};

// No JSX: the Model layer has no .tsx files (see __tests__/layerShape.test.ts).
export function DependenciesProvider({ dependencies, stores, children }: Props) {
  const [container] = useState<Container>(() => ({ dependencies, stores: stores ?? createStores(dependencies) }));
  return createElement(DependenciesContext.Provider, { value: container }, children);
}

function useContainer(): Container {
  const container = useContext(DependenciesContext);
  if (container === null) throw new Error('Wrap the app (or the test) in a DependenciesProvider');
  return container;
}

export function useDependencies(): Dependencies {
  return useContainer().dependencies;
}

export function useStores(): AppStores {
  return useContainer().stores;
}
