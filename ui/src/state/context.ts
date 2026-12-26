import { createContext, useContext } from 'react';

import type { App } from './app';
import { useSelector } from './store';
import type { State } from './types';

export const AppContext = createContext<App | null>(null);

export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppContext is missing');
  return app;
}

export function useAppState<S>(selector: (state: State) => S) {
  return useSelector(useApp().store, selector);
}
