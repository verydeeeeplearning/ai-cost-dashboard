import { createRequire, Module } from 'node:module'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import nextConfig from '../../next.config'
import { installUiNextHttpConfig } from './enterprise-ui-next-http-next-config'
// 모든 Next 소비 모듈을 읽기 전에 owning process/root에만 test-only customConfig를 공급한다.
if (process.env.ENTERPRISE_UI_NEXT_HTTP !== 'true')
  throw new Error('격리 Next HTTP 전용 진입점입니다.')
const root = fileURLToPath(new URL('../../', import.meta.url))
installUiNextHttpConfig(root, {
  ...nextConfig,
  webpack: (config, options) => {
    config = nextConfig.webpack?.(config, options) ?? config
    process.stdout.write(`UI_NEXT_WEBPACK ${options.isServer} ${options.nextRuntime}\n`)
    if (options.isServer && options.nextRuntime !== 'edge') {
      for (const [stem, source, target] of [
        [
          'server-container',
          'src/infrastructure/config/server-container',
          './enterprise-ui-next-http-container.ts',
        ],
        ['client', 'src/infrastructure/db/client', './enterprise-ui-next-http-database.ts'],
      ]) {
        const owningSource = resolve(root, source!),
          replacement = fileURLToPath(new URL(target!, import.meta.url))
        config.plugins.push(
          new options.webpack.NormalModuleReplacementPlugin(
            new RegExp(`(?:^|[/\\\\])${stem}(?:\\.ts)?$`),
            (resource: { context: string; request: string }) => {
              const resolved = resolve(resource.context, resource.request)
              if (
                resource.request === `@/${source!.slice(4)}` ||
                resolved === owningSource ||
                resolved === owningSource + '.ts'
              ) {
                process.stdout.write(`UI_NEXT_REPLACE ${stem}\n`)
                resource.request = replacement
              }
            },
          ),
        )
      }
    }
    if (options.isServer && options.nextRuntime !== 'edge')
      config.resolve.alias = {
        ...config.resolve.alias,
        [fileURLToPath(
          new URL('../../src/infrastructure/config/server-container.ts', import.meta.url),
        ) + '$']: fileURLToPath(new URL('./enterprise-ui-next-http-container.ts', import.meta.url)),
        [fileURLToPath(new URL('../../src/infrastructure/db/client.ts', import.meta.url)) + '$']:
          fileURLToPath(new URL('./enterprise-ui-next-http-database.ts', import.meta.url)),
        '@/infrastructure/config/server-container$': fileURLToPath(
          new URL('./enterprise-ui-next-http-container.ts', import.meta.url),
        ),
        '@/infrastructure/db/client$': fileURLToPath(
          new URL('./enterprise-ui-next-http-database.ts', import.meta.url),
        ),
      }
    // 격리 브라우저 프로세스만 메모리 cache를 사용한다. 기존 preview/cache는 수정하지 않는다.
    config.cache = { type: 'memory' }
    process.stdout.write('UI_CANONICAL_MEMORY_CACHE\n')
    return config
  },
})
const fixtureRequire = createRequire(import.meta.url),
  serverOnlyKey = fixtureRequire.resolve('server-only'),
  fixtureServerOnly = new Module(serverOnlyKey)
fixtureServerOnly.exports = {}
fixtureServerOnly.loaded = true
fixtureRequire.cache[serverOnlyKey] = fixtureServerOnly
void import('./enterprise-ui-v6v7-server')
