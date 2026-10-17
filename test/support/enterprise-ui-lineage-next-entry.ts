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
    // Own leaf 시험 조립만 바꾼다. server/API/composition은 기존 exact runtime을 사용한다.
    config.plugins.push(
      new options.webpack.NormalModuleReplacementPlugin(
        /(?:^|[/\\])server-ledger-tca-panel(?:\.tsx)?$/,
        (resource: { context: string; request: string }) => {
          const owning = resolve(root, 'src/app/enterprise/server/server-ledger-tca-panel')
          const path = resolve(resource.context, resource.request)
          if (
            path === owning ||
            path === owning + '.tsx' ||
            resource.request === '@/app/enterprise/server/server-ledger-tca-panel'
          )
            resource.request = fileURLToPath(
              new URL('./enterprise-ui-lineage-test-mount.tsx', import.meta.url),
            )
        },
      ),
    )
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
