import { createRequire, Module } from 'node:module'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getHeapStatistics } from 'node:v8'

async function main() {
  const root = resolve('.'),
    buildId = process.env.ENTERPRISE_PRESENTATION_BUILD_ID,
    runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID,
    uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
  if (
    !buildId ||
    !runId ||
    !uuid.test(buildId) ||
    !uuid.test(runId) ||
    getHeapStatistics().heap_size_limit < 8 * 1024 ** 3
  )
    throw new Error('생산 시연의 소유·메모리 설정이 다릅니다.')
  const build = resolve(root, '.data/enterprise-test-runs', buildId),
    workspace = resolve(build, 'build-workspace'),
    owner = JSON.parse(await readFile(resolve(build, 'build-owner.json'), 'utf8')),
    result = JSON.parse(await readFile(resolve(build, 'build-result.json'), 'utf8'))
  let descriptor
  try {
    descriptor = JSON.parse(
      await readFile(
        resolve(root, '.data/enterprise-test-runs', runId, 'presentation-runtime.json'),
        'utf8',
      ),
    )
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== 'ENOENT' ||
      process.env.ENTERPRISE_PRESENTATION_ACTION !== '--new'
    )
      throw error
  }
  const planned = (
    owner.runtime?.sessions ?? [
      {
        runId: owner.runtime?.runId,
        port: owner.runtime?.port,
        organizationId: descriptor?.bootstrap?.organizationId,
      },
    ]
  ).find((session: { runId: string }) => session.runId === runId)
  if (
    owner.runId !== buildId ||
    owner.root !== root ||
    owner.workspace !== workspace ||
    result.code !== 0 ||
    result.runId !== buildId ||
    !planned ||
    !uuid.test(planned.organizationId ?? '') ||
    !/^[0-9]{4,5}$/.test(planned.port ?? '') ||
    Number(planned.port) < 1024 ||
    Number(planned.port) > 65535 ||
    (descriptor &&
      (planned.port !== new URL(descriptor.origin).port ||
        planned.organizationId !== descriptor.bootstrap.organizationId)) ||
    (process.env.ENTERPRISE_PRESENTATION_ACTION === '--new' && descriptor)
  )
    throw new Error('완료한 격리 생산 빌드와 현재 DB의 소유 참조가 다릅니다.')
  const require = createRequire(import.meta.url),
    nextRequire = createRequire(require.resolve('next/package.json')),
    envKey = nextRequire.resolve('@next/env'),
    original = nextRequire('@next/env'),
    cached = nextRequire.cache[envKey]
  if (!cached) throw new Error('생산 환경 loader를 확인하지 못했습니다.')
  let skipped = 0
  cached.exports = {
    ...original,
    loadEnvConfig: (directory: string) => {
      if (![root, workspace].includes(resolve(directory)))
        throw new Error('격리 생산 환경의 경로가 다릅니다.')
      skipped++
      return { combinedEnv: process.env, parsedEnv: {}, loadedEnvFiles: [] }
    },
  }
  process.env.NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT = (owner.runtime.sessions ?? [planned])
    .map((session: { port: string }) => session.port)
    .join(',')
  process.env.ENTERPRISE_UI_NEXT_HTTP = 'true'
  const serverOnlyKey = require.resolve('server-only'),
    stub = new Module(serverOnlyKey)
  stub.exports = {}
  stub.loaded = true
  require.cache[serverOnlyKey] = stub
  await import('next/dist/server/node-environment')
  const compiled = JSON.parse(
    await readFile(resolve(workspace, '.next/required-server-files.json'), 'utf8'),
  )
  if (compiled.config?.distDir !== '.next')
    throw new Error('완료한 생산 빌드의 출력 경로가 다릅니다.')
  const { installUiNextHttpConfig } = await import('./enterprise-ui-next-http-next-config')
  installUiNextHttpConfig(workspace, compiled.config)
  const { runPresentationRuntime } = await import('./presentation-runtime-server')
  console.log(
    'PRESENTATION_PRODUCTION_BUILD',
    JSON.stringify({ buildId, workspace, sourceTreeHash: owner.sourceTreeHash }),
  )
  await runPresentationRuntime({
    port: Number(planned.port),
    organizationId: planned.organizationId,
    skippedEnvLoads: () => skipped,
    production: true,
    nextDirectory: workspace,
    nextConfig: compiled.config,
  })
}
void main().catch((error) => {
  console.error(error instanceof Error ? error.message : '생산 시연을 열지 못했습니다.')
  process.exitCode = 1
})
