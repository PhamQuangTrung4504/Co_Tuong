import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

export default defineConfig(({ command }) => {
  const proc = (
    globalThis as {
      process?: { argv?: string[]; env?: Record<string, string | undefined> };
    }
  ).process;
  const envBase = proc?.env?.VITE_BASE;
  const isPreview = proc?.argv?.includes('preview') ?? false;
  const base =
    envBase ?? (command === 'serve' && !isPreview ? '/' : '/Co_Tuong/');
  return {
    base,
  plugins: [react()],
  server: {
    headers: isolationHeaders,
  },
  preview: {
    headers: isolationHeaders,
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom'],
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
        },
      },
    },
  },
  };
});
