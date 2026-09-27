import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const srcDir = fileURLToPath(new URL('./src', import.meta.url))
// server-only는 Next.js 서버 번들에서만 빈 모듈이고, Vitest에서는 가져오는 즉시 예외를 던진다.
const serverOnlyStub = fileURLToPath(new URL('./test/support/server-only.ts', import.meta.url))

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
      exclude: ['src/app/**', 'src/**/*.d.ts'],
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
