import type {
  SourceSelection,
  StyleId,
  TargetSelection,
} from '@/backend/types';

export interface Prefs {
  source: SourceSelection;
  target: TargetSelection;
  style: StyleId;
  sidebarCollapsed: boolean;
  smooth: boolean;
}

const KEY = 'koto-translate.prefs';

export const DEFAULT_PREFS: Prefs = {
  source: 'auto',
  target: 'auto',
  style: 'natural',
  sidebarCollapsed: false,
  smooth: false,
};

export function loadPrefs(): Prefs {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { ...DEFAULT_PREFS, ...(stored as Partial<Prefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    return;
  }
}
