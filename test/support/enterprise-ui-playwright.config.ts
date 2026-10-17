import { enterpriseUiOrigin, enterpriseUiArtifactPath } from './enterprise-ui-runtime-paths'
import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '../e2e/enterprise-ui',
  outputDir: enterpriseUiArtifactPath(
    '../../output/playwright/enterprise-ui/results',
    'output/playwright/enterprise-ui/results',
  ),
  workers: 1,
  timeout: 240000,
  reporter: [
    ['list'],
    [
      'json',
      {
        outputFile: resolve(
          enterpriseUiArtifactPath('output/playwright/enterprise-ui/results.json'),
        ),
      },
    ],
  ],
  use: {
    baseURL: enterpriseUiOrigin(3184),
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
