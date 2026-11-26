import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 30000,
  retries: 0,
  outputDir: './out/playwright',
  use: { baseURL: process.env.CINDERBOUND_URL ?? 'http://127.0.0.1:4187', screenshot:'only-on-failure' },
  webServer: process.env.CINDERBOUND_URL ? undefined : {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4187 --strictPort',
    url: 'http://127.0.0.1:4187',
    reuseExistingServer: true,
  },
  projects: [
    { name:'desktop', use:{ ...devices['Desktop Chrome'], launchOptions:{args:['--enable-unsafe-swiftshader']}} },
    { name:'mobile-chromium', use:{ ...devices['Pixel 7'], launchOptions:{args:['--enable-unsafe-swiftshader']}} },
    { name:'mobile-webkit', use:{ ...devices['iPhone 13'] } },
  ],
});
