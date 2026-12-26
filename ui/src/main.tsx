import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { loadBackend } from './backend';
import './index.css';
import { createApp } from './state/app';

async function boot() {
  const app = createApp(await loadBackend());
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App app={app} />
    </StrictMode>,
  );
  void app.start();
}

void boot();
