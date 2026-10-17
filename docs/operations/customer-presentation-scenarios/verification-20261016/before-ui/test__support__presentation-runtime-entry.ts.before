import { getHeapStatistics } from 'node:v8'
import { createRequire, Module } from 'node:module'
import { fileURLToPath } from 'node:url'
import { resolve, relative } from 'node:path'
import { createServer } from 'node:net'
import { mkdir, writeFile, readFile } from 'node:fs/promises'

async function main() {
  console.log(
    'PRESENTATION_HEAP',
    JSON.stringify({ pid: process.pid, limit: getHeapStatistics().heap_size_limit }),
  )
  if (getHeapStatistics().heap_size_limit < 8 * 1024 ** 3)
    throw new Error('실제 서버의 8GiB 메모리 설정을 확인하지 못했습니다.')
  const root = fileURLToPath(new URL('../../', import.meta.url)),
    require = createRequire(import.meta.url)
  const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
  if (!runId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(runId))
    throw new Error('로컬 실행 ID가 필요합니다.')
  const isolatedRoot = resolve(root, '.data/enterprise-test-runs', runId),
    tsconfigPath = resolve(isolatedRoot, 'presentation-tsconfig.json')
  await mkdir(isolatedRoot, { recursive: true })
  await writeFile(
    tsconfigPath,
    JSON.stringify(
      {
        extends: resolve(root, 'tsconfig.json').replaceAll('\\', '/'),
        compilerOptions: { baseUrl: root.replaceAll('\\', '/'), paths: { '@/*': ['src/*'] } },
        include: [
          'next-env.d.ts',
          relative(isolatedRoot, resolve(root, 'src')).replaceAll('\\', '/') + '/**/*.ts',
          relative(isolatedRoot, resolve(root, 'src')).replaceAll('\\', '/') + '/**/*.tsx',
          'presentation-next/dev/types/**/*.ts',
        ],
      },
      null,
      2,
    ) + '\n',
  )
  const ts = require('typescript') as typeof import('typescript')
  const sourceConfig = ts.readConfigFile(tsconfigPath, ts.sys.readFile)
  const checkedConfig = ts.parseJsonConfigFileContent(
    sourceConfig.config,
    ts.sys,
    isolatedRoot,
    undefined,
    tsconfigPath,
  )
  if (sourceConfig.error || checkedConfig.errors.length || checkedConfig.fileNames.length === 0)
    throw new Error('격리 TypeScript 입력 경로를 확인하지 못했습니다.')
  const typesKey = require.resolve('next/dist/lib/typescript/writeAppTypeDeclarations')
  const types = require(typesKey) as {
    writeAppTypeDeclarations: (args: {
      baseDir: string
      distDir: string
      [key: string]: unknown
    }) => Promise<void>
  }
  const typesModule = require.cache[typesKey]
  if (!typesModule) throw new Error('Next 타입 선언 writer를 확인하지 못했습니다.')
  typesModule.exports = {
    ...types,
    writeAppTypeDeclarations: (args: Parameters<typeof types.writeAppTypeDeclarations>[0]) => {
      if (resolve(args.baseDir) !== resolve(root))
        throw new Error('Next 타입 선언의 소유 경로가 다릅니다.')
      return types.writeAppTypeDeclarations({
        ...args,
        baseDir: isolatedRoot,
        distDir: relative(isolatedRoot, resolve(root, args.distDir)),
      })
    },
  }
  const agentKey = require.resolve('next/dist/server/lib/generate-agent-files'),
    agent = require(agentKey) as { writeAgentFiles: (directory: string) => void }
  const agentModule = require.cache[agentKey]
  if (!agentModule) throw new Error('Next 생성 문서 writer를 확인하지 못했습니다.')
  agentModule.exports = {
    ...agent,
    writeAgentFiles: (directory: string) => {
      if (resolve(directory) !== resolve(root))
        throw new Error('Next 생성 문서의 소유 경로가 다릅니다.')
      return agent.writeAgentFiles(isolatedRoot)
    },
  }
  const nextRequire = createRequire(require.resolve('next/package.json'))
  const envKey = nextRequire.resolve('@next/env'),
    original = nextRequire('@next/env') as Record<string, unknown>
  const cached = nextRequire.cache[envKey]
  if (!cached) throw new Error('Next 환경 loader를 확인하지 못했습니다.')
  let skippedEnvLoads = 0
  cached.exports = {
    ...original,
    loadEnvConfig: (directory: string) => {
      if (resolve(directory) !== resolve(root))
        throw new Error('로컬 실행의 환경 loader 범위가 다릅니다.')
      skippedEnvLoads++
      return { combinedEnv: process.env, parsedEnv: {}, loadedEnvFiles: [] }
    },
  }
  await import('next/dist/server/node-environment')
  let requestedPort = 0
  if (['--resume', '--recover'].includes(process.env.ENTERPRISE_PRESENTATION_ACTION ?? '')) {
    try {
      const saved = JSON.parse(
        await readFile(resolve(isolatedRoot, 'presentation-runtime.json'), 'utf8'),
      ) as { runId?: string; origin?: string }
      const url = new URL(saved.origin ?? '')
      if (
        saved.runId !== runId ||
        url.protocol !== 'http:' ||
        url.hostname !== 'localhost' ||
        !url.port ||
        Number(url.port) < 1024 ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
      )
        throw new Error('저장한 로컬 포트의 소유 범위가 다릅니다.')
      requestedPort = Number(url.port)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  const port = await new Promise<number>((ready, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(requestedPort, '127.0.0.1', () => {
      const address = probe.address()
      if (!address || typeof address === 'string') {
        probe.close()
        reject(new Error('로컬 포트를 확인하지 못했습니다.'))
        return
      }
      probe.close((error) => (error ? reject(error) : ready(address.port)))
    })
  })
  process.env.NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT = String(port)
  process.env.ENTERPRISE_UI_NEXT_HTTP = 'true'
  process.env.NEXT_DIST_DIR = `.data/enterprise-test-runs/${process.env.ENTERPRISE_TEST_STORAGE_RUN_ID}/presentation-next`
  const { installUiNextHttpConfig } = await import('./enterprise-ui-next-http-next-config')
  const config = (await import('../../next.config')).default
  installUiNextHttpConfig(root, {
    ...config,
    devIndicators: false,
    typescript: { ...config.typescript, tsconfigPath: relative(root, tsconfigPath) },
    webpack: (webpackConfig, options) => {
      if (options.isServer && options.nextRuntime !== 'edge') {
        for (const [stem, source, target] of [
          [
            'server-container',
            'src/infrastructure/config/server-container',
            './enterprise-ui-next-http-container.ts',
          ],
          ['client', 'src/infrastructure/db/client', './enterprise-ui-next-http-database.ts'],
        ]) {
          const owning = resolve(root, source!),
            replacement = fileURLToPath(new URL(target!, import.meta.url))
          webpackConfig.plugins.push(
            new options.webpack.NormalModuleReplacementPlugin(
              new RegExp(`(?:^|[/\\\\])${stem}(?:\\.ts)?$`),
              (resource: { context: string; request: string }) => {
                const actual = resolve(resource.context, resource.request)
                if (
                  resource.request === `@/${source!.slice(4)}` ||
                  actual === owning ||
                  actual === owning + '.ts'
                )
                  resource.request = replacement
              },
            ),
          )
        }
        webpackConfig.resolve.alias = {
          ...webpackConfig.resolve.alias,
          [resolve(root, 'src/infrastructure/config/server-container.ts') + '$']: fileURLToPath(
            new URL('./enterprise-ui-next-http-container.ts', import.meta.url),
          ),
          [resolve(root, 'src/infrastructure/db/client.ts') + '$']: fileURLToPath(
            new URL('./enterprise-ui-next-http-database.ts', import.meta.url),
          ),
          '@/infrastructure/config/server-container$': fileURLToPath(
            new URL('./enterprise-ui-next-http-container.ts', import.meta.url),
          ),
          '@/infrastructure/db/client$': fileURLToPath(
            new URL('./enterprise-ui-next-http-database.ts', import.meta.url),
          ),
        }
      }
      return webpackConfig
    },
  })
  const serverOnlyKey = require.resolve('server-only'),
    stub = new Module(serverOnlyKey)
  stub.exports = {}
  stub.loaded = true
  require.cache[serverOnlyKey] = stub
  const { runPresentationRuntime } = await import('./presentation-runtime-server')
  await runPresentationRuntime({ port, skippedEnvLoads: () => skippedEnvLoads })
}
void main().catch((error) => {
  console.error(error instanceof Error ? error.message : '로컬 실행을 준비하지 못했습니다.')
  process.exitCode = 1
})
