import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '../e2e/enterprise-ui',
  outputDir: '../../output/playwright/enterprise-ui/results',
  workers: 1,
  timeout: 240000,
  reporter: [
    ['list'],
    ['json', { outputFile: resolve('output/playwright/enterprise-ui/results.json') }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:3184',
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
