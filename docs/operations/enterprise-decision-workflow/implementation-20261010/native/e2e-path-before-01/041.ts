import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '../e2e/enterprise-ui-exports',
  outputDir: resolve('output/enterprise-ui-exports/browser'),
  workers: 1,
  expect: { timeout: 30000 },
  timeout: 180000,
  reporter: [
    ['list'],
    ['json', { outputFile: resolve('output/enterprise-ui-exports/browser-results.json') }],
  ],
  use: {
    baseURL: `http://127.0.0.1:${process.env.ENTERPRISE_UI_SERVER_PORT ?? '3188'}`,
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
