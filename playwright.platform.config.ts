import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const ENV_FILE = '.env.platform.local'
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE)

const required = [
  'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
  'CLERK_SECRET_KEY',
  'PLATFORM_TEST_ADMIN_EMAIL',
  'PLATFORM_TEST_EDITOR_EMAIL',
  'PLATFORM_TEST_APPROVER_EMAIL',
  'PLATFORM_TEST_VIEWER_EMAIL',
  'PLATFORM_TEST_OTHER_EDITOR_EMAIL',
] as const
const missing = required.filter((name) => !process.env[name]?.trim())
if (missing.length > 0) {
  throw new Error(`플랫폼 E2E 환경 변수 이름이 누락됐다: ${missing.join(', ')}`)
}
process.env.CLERK_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY

const PORT = 3200
const DB_PORT = 5434
const localDatabaseUrl = `postgresql://postgres@127.0.0.1:${DB_PORT}/postgres?sslmode=disable`

export default defineConfig({
  testDir: 'test/e2e/platform',
  outputDir: 'test-results-platform',
  fullyParallel: true,
  // 로컬 PGlite의 연결 3개(작업자 2개의 시험 준비 연결과 서버 풀 1개)에 맞춰, 외부 로그인 흐름의 동시 실행 수를 제한한다.
  workers: 2,
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'ko-KR' },
  projects: [
    { name: 'clerk-setup', testMatch: /clerk\.setup\.ts/ },
    {
      name: 'public-pages',
      testMatch: /public-pages\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'invitations',
      testMatch: /invitations\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'authentication',
      testMatch: /authentication\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'projects',
      testMatch: /projects\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'save-flow',
      testMatch: /save-flow\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'organization-settings',
      testMatch: /organization-settings\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'platform-roles',
      testMatch: /platform-roles\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'budgets',
      testMatch: /budget\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'experiments',
      testMatch: /experiments\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'public-links',
      testMatch: /public-links\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'imports',
      testMatch: /import\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'verification-captures',
      testMatch: /verification-captures\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'catalog-management',
      testMatch: /catalog-management-captures\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'cross-organization',
      testMatch: /cross-organization\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'share-link-save',
      testMatch: /share-link-save\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'comparisons',
      testMatch: /price-refresh\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'fx-selection',
      testMatch: /fx-selection\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'budget-actuals',
      testMatch: /budget-actuals\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'data-integration-isolation',
      testMatch: /data-integration-isolation\.spec\.ts/,
      dependencies: ['clerk-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // 공개 현재 버전을 바꾸므로, 다른 플랫폼 E2E가 모두 끝난 뒤 실행한다.
      name: 'catalog-publication',
      testMatch: /catalog-publication\.spec\.ts/,
      dependencies: [
        'clerk-setup',
        'public-pages',
        'invitations',
        'authentication',
        'projects',
        'save-flow',
        'organization-settings',
        'platform-roles',
        'budgets',
        'experiments',
        'public-links',
        'imports',
        'verification-captures',
        'catalog-management',
        'cross-organization',
        'share-link-save',
        'comparisons',
        'fx-selection',
        'budget-actuals',
        'data-integration-isolation',
      ],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // 공개 현재 버전을 다시 발행하고 철회하므로, 가격 발행 E2E 뒤에 실행한다(2C-3단계 3-7).
      name: 'publication-refresh',
      testMatch: /publication-refresh\.spec\.ts/,
      dependencies: ['clerk-setup', 'catalog-publication'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // 공개 범위에 자동 수집 출처를 추가하므로, 공개 출처 목록을 읽는 다른 E2E가 모두 끝난 뒤 실행한다(2C-4단계 4-7).
      name: 'ingestion-recovery',
      testMatch: /ingestion-recovery\.spec\.ts/,
      dependencies: ['clerk-setup', 'publication-refresh'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // 공개 현재 버전에 성능 곡선을 발행하고 철회하므로, 자동 수집 E2E 뒤에 실행한다(2C-5단계 5-7).
      name: 'benchmark-selection',
      testMatch: /benchmark-selection\.spec\.ts/,
      dependencies: ['clerk-setup', 'ingestion-recovery'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // 모델과 성능을 발행하므로 기존 공개 가격·곡선의 발행 시험 뒤에 실행한다(DW2-7).
      name: 'decision-data-management',
      testMatch: /decision-data-management\.spec\.ts/,
      dependencies: ['clerk-setup', 'benchmark-selection'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: `pnpm db:local --memory --port ${DB_PORT} --max-connections 3`,
      port: DB_PORT,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm build && pnpm start --port ${PORT}`,
      url: `http://localhost:${PORT}/mix`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY!,
        CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY!,
        CLERK_PUBLISHABLE_KEY: process.env.CLERK_PUBLISHABLE_KEY!,
        DATABASE_URL: localDatabaseUrl,
        DATABASE_URL_UNPOOLED: localDatabaseUrl,
        DATABASE_POOL_MAX: '1',
        PLATFORM_ADMIN_EMAILS: process.env.PLATFORM_TEST_ADMIN_EMAIL!,
        PLATFORM_REQUIRED: 'database,auth',
        NEXT_DIST_DIR: '.next-platform',
        // 운영과 같이 공개 기준정보를 HTTP로 읽는다. 발행 반영 E2E(2C-3단계 3-7)가 이 방식을 검증한다.
        NEXT_PUBLIC_CATALOG_MODE: 'http',
      },
    },
  ],
})
