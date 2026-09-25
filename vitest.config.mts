import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const srcDir = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': srcDir },
  },
  test: {
    environment: 'node',
    include: ['test/unit/**/*.test.{ts,tsx}', 'test/integration/**/*.test.{ts,tsx}'],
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
