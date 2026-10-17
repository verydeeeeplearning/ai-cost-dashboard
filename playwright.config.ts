import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const PORT = process.env.DECISION_HTTP_E2E === '1' ? 3102 : 3100

// 설치된 Playwright 브라우저와 버전이 다른 환경(예: 원격 실행 환경)에서는 미리 설치한 Chromium을 사용한다.
const PRESET_CHROMIUM = '/opt/pw-browsers/chromium'
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  (existsSync(PRESET_CHROMIUM) ? PRESET_CHROMIUM : undefined)

export default defineConfig({
  testDir: 'test/e2e',
  testIgnore: ['platform/**', 'token-supply-chain-ui/**', 'uiux/**'],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    ...(executablePath === undefined ? {} : { launchOptions: { executablePath } }),
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, grepInvert: /@scrollbar/ },
    {
      // 스크롤 막대가 본문 폭을 차지하는 환경의 배치는 Playwright가 기본으로 적용하는 스크롤 막대 숨김 없이 확인한다.
      name: 'chromium-scrollbar',
      grep: /@scrollbar/,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          ...(executablePath === undefined ? {} : { executablePath }),
          ignoreDefaultArgs: ['--hide-scrollbars'],
        },
      },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/mix`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      ...(process.env.DECISION_HTTP_E2E === '1' ? { NEXT_PUBLIC_CATALOG_MODE: 'http' } : {}),
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '',
      CLERK_SECRET_KEY: '',
      DATABASE_URL: '',
    },
  },
})
