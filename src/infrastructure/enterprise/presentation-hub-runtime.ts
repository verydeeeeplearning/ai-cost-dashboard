import 'server-only'
import { isPresentationTransportFailure } from './presentation-upstream'
import type { PresentationHubBootstrap } from '@/application/enterprise/dtos/presentation-hub'
import type { LocalPresentationBootstrap } from '@/application/enterprise/dtos/local-presentation'
const key = Symbol.for('ai-cost-dashboard/presentation-hub/1')
interface Runtime {
  readonly origin: string
  readonly bootstrap: PresentationHubBootstrap
  readonly handle: (request: Request) => Promise<Response>
  readonly mutate?: (request: Request) => Promise<Response>
  readonly workspaces?: readonly LocalPresentationBootstrap[]
}
export function installPresentationHubRuntime(runtime: Runtime) {
  const origin = new URL(runtime.origin)
  if (
    origin.protocol !== 'http:' ||
    origin.hostname !== 'localhost' ||
    !origin.port ||
    origin.pathname !== '/' ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash
  )
    throw new Error('로컬 화면 주소가 다릅니다.')
  Object.defineProperty(globalThis, key, { value: runtime, configurable: true })
}
function match(query: URLSearchParams, host: string | null) {
  const runtime = Reflect.get(globalThis, key) as Runtime | undefined
  if (!runtime || host !== new URL(runtime.origin).host) return null
  const b = runtime.bootstrap
  for (const [name, value] of Object.entries({
    organizationId: b.organizationId,
    dataMode: b.dataMode,
    presentationSession: b.sessionId,
    dataset: b.datasetVersion,
  }))
    if (query.getAll(name).length !== 1 || query.get(name) !== value) return null
  return runtime
}
export function resolvePresentationHub(query: URLSearchParams, host: string | null) {
  return match(query, host)?.bootstrap ?? null
}
export function resolvePresentationHubEntry(host: string | null) {
  const runtime = Reflect.get(globalThis, key) as Runtime | undefined
  return runtime && host === new URL(runtime.origin).host ? runtime.bootstrap : null
}
export function resolvePresentationHubWorkspace(query: URLSearchParams, host: string | null) {
  if (query.getAll('presentationCase').length !== 1) return null
  const workspace = match(query, host)?.workspaces?.find(
    (w) => w.catalogKey === query.get('presentationCase'),
  )
  if (!workspace) return null
  const evaluations = query.getAll('evaluationRunId')
  if (
    evaluations.length > 1 ||
    (evaluations.length === 1 &&
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(evaluations[0]!))
  )
    return null
  return evaluations.length
    ? {
        ...workspace,
        evaluationRunId: evaluations[0]!,
        expectedFingerprint:
          evaluations[0] === workspace.evaluationRunId ? workspace.expectedFingerprint : undefined,
      }
    : workspace
}
export async function handlePresentationHub(request: Request) {
  const url = new URL(request.url),
    runtime = match(url.searchParams, request.headers.get('host'))
  if (!runtime) return new Response(null, { status: 404 })
  if (
    !['GET', 'POST'].includes(request.method) ||
    (request.headers.get('origin') !== null && request.headers.get('origin') !== runtime.origin) ||
    (request.method === 'POST' &&
      (request.headers.get('origin') !== runtime.origin ||
        request.headers.get('authorization') !== 'Bearer synthetic-session'))
  )
    return new Response(null, { status: 403 })
  if (request.method === 'GET' && url.searchParams.get('format') === 'csv')
    return new Response(null, {
      status: 405,
      headers: { Allow: 'POST', 'Cache-Control': 'private, no-store' },
    })
  try {
    if (request.method === 'POST')
      return runtime.mutate ? await runtime.mutate(request) : new Response(null, { status: 405 })
    return await runtime.handle(request)
  } catch (error) {
    console.error('PRESENTATION_QUERY_FAILED', error instanceof Error ? error.message : '조회 오류')
    const transport =
      isPresentationTransportFailure(error) ||
      (error instanceof Error && 'code' in error && error.code === 'UPSTREAM_UNAVAILABLE')
    const code = transport
      ? 'UPSTREAM_UNAVAILABLE'
      : error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : 'INTERNAL_ERROR'
    return Response.json(
      { code, ...(transport ? { retryable: true } : {}) },
      {
        status: transport
          ? 503
          : code === 'INTERNAL_ERROR'
            ? 500
            : ['FORBIDDEN', 'EVIDENCE_ACCESS_REVOKED'].includes(code)
              ? 403
              : code === 'NOT_FOUND'
                ? 404
                : code === 'MALFORMED_REQUEST'
                  ? 400
                  : 409,
        headers: { 'Cache-Control': 'private, no-store' },
      },
    )
  }
}
