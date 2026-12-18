import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/be-vietnam-pro/800.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import './styles/fonts.css';
import './styles/global.css';
import { registerIsolationWorker } from './engine/isolation';
import { App } from './App';

registerIsolationWorker();

async function ensureFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const glyphs = '帥仕相傌俥炮兵將士象馬車砲卒楚河漢界隱';
  await Promise.race([
    Promise.all([
      document.fonts.load('700 64px "Noto Serif SC Xiangqi"', glyphs),
      document.fonts.ready,
    ]),
    new Promise((resolve) => setTimeout(resolve, 1200)),
  ]);
}

async function bootstrap(): Promise<void> {
  await ensureFontsReady();
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Root container #root not found');
  }
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
