import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'
const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
if (!/^[a-f0-9-]{36}$/.test(runId ?? '')) throw new Error('고유 브라우저 증거 run ID가 필요합니다.')
const output = resolve('output/playwright', runId!, 'token-supply-chain-ui')
export default defineConfig({
  testDir: '../e2e/token-supply-chain-ui',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 600000,
  expect: { timeout: 30000 },
  outputDir: resolve(output, 'browser'),
  reporter: [['list'], ['json', { outputFile: resolve(output, 'browser-results.json') }]],
  use: {
    baseURL: 'http://localhost:3201',
    locale: 'ko-KR',
    colorScheme: 'light',
    viewport: { width: 1440, height: 1000 },
    actionTimeout: 30000,
    navigationTimeout: 60000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
