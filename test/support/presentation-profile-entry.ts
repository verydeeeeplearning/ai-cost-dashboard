import { createRequire, Module } from 'node:module'
import { Session } from 'node:inspector'
import { writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

async function main() {
  const require = createRequire(import.meta.url),
    key = require.resolve('server-only'),
    stub = new Module(key)
  stub.exports = {}
  stub.loaded = true
  require.cache[key] = stub
  const { readonlyQuerySnapshotDiagnostics } =
    await import('../../src/infrastructure/db/readonly-query-snapshot')
  const { presentationTargetReadDiagnostics } =
    await import('../../src/infrastructure/enterprise/presentation-case-target-reader')
  readonlyQuerySnapshotDiagnostics.report = (value) =>
    console.log('PRESENTATION_QUERY_PROFILE', JSON.stringify(value))
  const profiler = new Session()
  profiler.connect()
  const post = (method: string) =>
    new Promise<object>((resolve, reject) => {
      profiler.post(method, (error, result) => (error ? reject(error) : resolve(result ?? {})))
    })
  const profileCpu = process.env.ENTERPRISE_PRESENTATION_PROFILE_CPU !== '0'
  if (profileCpu) await post('Profiler.enable')
  let reads = 0
  presentationTargetReadDiagnostics.report = (value) => {
    console.log('PRESENTATION_TARGET_PROFILE', JSON.stringify(value))
    if (!profileCpu) return
    reads++
    if (reads === 1) void post('Profiler.start')
    if (reads === 120)
      void post('Profiler.stop')
        .then(async (result) => {
          if (!('profile' in result)) throw new Error('CPU profile 응답이 없습니다.')
          const { profile } = result
          const output =
            'docs/operations/customer-presentation-scenarios/remediation-20261017/list-' +
            randomUUID() +
            '.cpuprofile'
          await writeFile(output, JSON.stringify(profile), { flag: 'wx' })
          console.log('PRESENTATION_CPU_PROFILE', output)
          profiler.disconnect()
        })
        .catch(() => console.error('PRESENTATION_CPU_PROFILE_FAILED'))
  }
  await import('./presentation-production-entry')
}
void main().catch((error) => {
  console.error(error instanceof Error ? error.message : '조회 계측을 시작하지 못했습니다.')
  process.exitCode = 1
})
