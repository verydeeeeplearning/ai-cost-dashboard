import { createRequire, Module } from 'node:module'
import { resolve } from 'node:path'
import { installUiNextHttpConfig } from './enterprise-ui-next-http-next-config'
import nextConfig from '../../next.config'

if (process.env.ENTERPRISE_UIUX_NEXT_PREVIEW !== 'true')
  throw new Error('격리 UI/UX Next 검증 전용입니다.')
const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(runId ?? ''))
  throw new Error('고유 저장 run ID가 필요합니다.')
process.env.ENTERPRISE_UI_SERVER_PORT = '3201'
process.env.NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT = '3201'
const root = process.cwd()
installUiNextHttpConfig(root, {
  ...nextConfig,
  // 기능 검사 도중 개발 경로가 폐기되어 다시 컴파일되지 않도록 보관합니다.
  // 운영 설정·행동 제한 시간·제품 성능 목표는 변경하지 않습니다.
  onDemandEntries: { maxInactiveAge: 30 * 60 * 1000, pagesBufferLength: 64 },
  experimental: { ...nextConfig.experimental, webpackMemoryOptimizations: true },
  distDir: `.data/enterprise-test-runs/${runId}/uiux-next`,
  webpack(config, options) {
    config.cache = false
    config.resolve.alias = {
      ...config.resolve.alias,
      '@clerk/nextjs$': resolve(root, 'output/decision-next-20261012/clerk.tsx'),
    }
    if (options.isServer && options.nextRuntime !== 'edge') {
      for (const [stem, source, target] of [
        [
          'server-container',
          'src/infrastructure/config/server-container',
          'test/support/enterprise-ui-next-http-container.ts',
        ],
        [
          'client',
          'src/infrastructure/db/client',
          'test/support/enterprise-ui-next-http-database.ts',
        ],
      ] as const) {
        const owning = resolve(root, source)
        config.plugins.push(
          new options.webpack.NormalModuleReplacementPlugin(
            new RegExp(`(?:^|[/\\\\])${stem}(?:\\.ts)?$`),
            (resource: { context: string; request: string }) => {
              const resolved = resolve(resource.context, resource.request)
              if (
                resource.request === `@/${source.slice(4)}` ||
                resolved === owning ||
                resolved === `${owning}.ts`
              )
                resource.request = resolve(root, target)
            },
          ),
        )
      }
    }
    return config
  },
})
const require = createRequire(import.meta.url),
  key = require.resolve('server-only'),
  stub = new Module(key)
stub.exports = {}
stub.loaded = true
require.cache[key] = stub
require('next/dist/server/node-environment')
void import('./uiux-next-server')
