import { isTauri } from '@tauri-apps/api/core';

import { tauriBackend } from './tauri';
import type { Backend } from './types';

export async function loadBackend(): Promise<Backend> {
  if (import.meta.env.DEV && !isTauri()) {
    const { mockBackend } = await import('./mock');
    return mockBackend(new URLSearchParams(window.location.search));
  }
  return tauriBackend;
}
