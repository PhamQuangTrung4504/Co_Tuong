import { defineConfig } from '@playwright/test';

const isWin =
  (globalThis as { process?: { platform?: string } }).process?.platform === 'win32';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:4173/Co_Tuong/',
    headless: true,
    viewport: { width: 1440, height: 900 },
    launchOptions: {
      args: isWin
        ? ['--use-gl=angle', '--use-angle=d3d11']
        : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/Co_Tuong/',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
