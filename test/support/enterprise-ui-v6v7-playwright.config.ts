import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '../e2e/enterprise-ui-v6v7',
  outputDir: resolve('output/enterprise-ui-v6v7/final/browser'),
  workers: 1,
  expect: { timeout: 30000 },
  timeout: 300000,
  reporter: [
    ['list'],
    ['json', { outputFile: resolve('output/enterprise-ui-v6v7/final/browser-results.json') }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:3192',
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
