import { createRequire, Module } from 'node:module'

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
  presentationTargetReadDiagnostics.report = (value) =>
    console.log('PRESENTATION_TARGET_PROFILE', JSON.stringify(value))
  await import('./presentation-production-entry')
}
void main().catch((error) => {
  console.error(error instanceof Error ? error.message : '조회 계측을 시작하지 못했습니다.')
  process.exitCode = 1
})
