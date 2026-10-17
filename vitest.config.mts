import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { assertEnterpriseTestStorageBudget } from './test/support/enterprise-test-storage-budget.mjs'

const srcDir = fileURLToPath(new URL('./src', import.meta.url))
// coordinator에서 한 번 생성해 모든 프로젝트/worker의 새 디스크 DB 상한을 공유한다.
process.env.ENTERPRISE_TEST_STORAGE_RUN_ID ??= randomUUID()
// server-only는 Next.js 서버 번들에서만 빈 모듈이고, Vitest에서는 가져오는 즉시 예외를 발생시킨다. 따라서 빈 모듈로 대체한다.
const serverOnlyStub = fileURLToPath(new URL('./test/support/server-only.ts', import.meta.url))
// PGlite(WASM Postgres)를 사용하는 통합 테스트 폴더다. 프로젝트 node에서 제외하고, 프로젝트 db에서 실행한다.
const databaseTests = [
  'test/integration/db/**/*.test.ts',
  'test/integration/http/**/*.test.ts',
  'test/integration/auth/**/*.test.ts',
  // 유스케이스를 PGlite DB와 함께 실행하는 시험이다.
  'test/integration/application/platform/**/*.test.ts',
  'test/integration/application/enterprise/**/*.test.ts',
  'test/integration/performance/**/*.test.ts',
]

await assertEnterpriseTestStorageBudget()
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': srcDir, 'server-only': serverOnlyStub },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['test/unit/**/*.test.ts', 'test/integration/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...databaseTests],
        },
      },
      {
        // PGlite 인스턴스는 메모리를 많이 사용하고, 시작에 1.8~4.9초가 필요하므로, 동시 실행 파일 수와 준비 단계(hook) 제한
        // 시간을 따로 정한다.
        extends: true,
        test: {
          name: 'db',
          environment: 'node',
          include: databaseTests,
          hookTimeout: 60_000,
          testTimeout: 30_000,
          maxWorkers: 2,
          // 동시 실행 수가 다른 프로젝트는 실행 순서 그룹(sequence.groupOrder)을 구분해야 한다. 따라서 db 프로젝트는 단위
          // 테스트 뒤에 실행한다.
          sequence: { groupOrder: 1 },
        },
      },
      {
        // 화면 컴포넌트는 브라우저 DOM을 흉내 내는 jsdom에서 검증한다.
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['test/unit/presentation/**/*.test.tsx'],
          setupFiles: ['test/setup/dom.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // src/app은 Next.js 라우트(프레임워크 계층)이므로 E2E로 검증한다.
      exclude: ['src/app/**', 'src/**/*.d.ts', '**/.design-autopilot/**'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: {
        'src/domain/**': { statements: 90, branches: 90, functions: 90, lines: 90 },
        'src/application/**': { statements: 90, branches: 90, functions: 90, lines: 90 },
        'src/infrastructure/**': { statements: 80, branches: 80, functions: 80, lines: 80 },
        'src/presentation/**': { statements: 70, branches: 70, functions: 70, lines: 70 },
      },
    },
  },
})
