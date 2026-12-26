import { Channel, invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';

import type { Backend, InstallProgress, TranslateProgress } from './types';

export const tauriBackend: Backend = {
  call: (command, args) => invoke(command, args),
  translate(requestId, request, onProgress) {
    const channel = new Channel<TranslateProgress>(onProgress);
    return invoke('translate', { requestId, request, onProgress: channel });
  },
  installUpdate(requestId, onProgress) {
    const channel = new Channel<InstallProgress>(onProgress);
    return invoke('install_update', { requestId, onProgress: channel });
  },
  openUrl: (url) => openUrl(url),
};
