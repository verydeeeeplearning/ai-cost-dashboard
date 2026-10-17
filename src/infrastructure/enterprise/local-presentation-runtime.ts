import 'server-only'
import type { LocalPresentationBootstrap } from '@/application/enterprise/dtos/local-presentation'
import { presentationCaseContext } from '@/application/enterprise/presentation-case-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'

const key = Symbol.for('ai-cost-dashboard/local-presentation-runtime/1')
interface Runtime {
  readonly origin: string
  readonly bootstrap: LocalPresentationBootstrap
}
/** 전용 로컬 프로세스만 설치합니다. 운영 환경 변수와 고객 연결 보류 설정은 바꾸지 않습니다. */
export function installLocalPresentationRuntime(value: Runtime) {
  const origin = new URL(value.origin)
  if (
    origin.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(origin.hostname) ||
    !origin.port ||
    Number(origin.port) < 1024 ||
    [3192, 3193].includes(Number(origin.port)) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new PlatformError('MALFORMED_REQUEST')
  presentationCaseContext(value.bootstrap)
  assertEnterpriseUuid(value.bootstrap.caseId)
  if (value.bootstrap.evaluationRunId !== null)
    assertEnterpriseUuid(value.bootstrap.evaluationRunId)
  if (
    !value.bootstrap.organizationName.trim() ||
    value.bootstrap.organizationName.length > 200 ||
    (value.bootstrap.expectedFingerprint !== undefined &&
      !/^[a-f0-9]{64}$/.test(value.bootstrap.expectedFingerprint))
  )
    throw new PlatformError('MALFORMED_REQUEST')
  Object.defineProperty(globalThis, key, {
    value: { origin: origin.origin, bootstrap: structuredClone(value.bootstrap) },
    configurable: true,
  })
}
export function resolveLocalPresentationBootstrap(
  query: Record<string, unknown>,
): LocalPresentationBootstrap | null {
  const runtime = Reflect.get(globalThis, key) as Runtime | undefined
  if (!runtime || query.host !== new URL(runtime.origin).host) return null
  const expected = runtime.bootstrap
  for (const field of [
    'organizationId',
    'dataMode',
    'sessionId',
    'datasetVersion',
    'catalogKey',
  ] as const)
    if (query[field] !== expected[field]) return null
  const result = structuredClone(expected)
  if (query.evaluationRunId !== undefined) {
    if (typeof query.evaluationRunId !== 'string') return null
    try {
      assertEnterpriseUuid(query.evaluationRunId)
    } catch {
      return null
    }
    return {
      ...result,
      evaluationRunId: query.evaluationRunId,
      expectedFingerprint:
        query.evaluationRunId === result.evaluationRunId ? result.expectedFingerprint : undefined,
    }
  }
  return result
}
