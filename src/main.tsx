import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerIsolationWorker } from './engine/isolation';
import './styles/global.css';
import { App } from './App';

registerIsolationWorker();

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root container #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
