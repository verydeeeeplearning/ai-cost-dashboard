import 'server-only'

export function isPresentationTransportFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if (error instanceof TypeError && error.message === 'fetch failed') return true
  const cause = error.cause
  return (
    !!cause &&
    typeof cause === 'object' &&
    'code' in cause &&
    /^(UND_ERR_|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE)/.test(String(cause.code))
  )
}
class PresentationUpstreamError extends Error {
  readonly code = 'UPSTREAM_UNAVAILABLE'
  constructor(path: string, cause: unknown) {
    super(`원천 조회를 완료하지 못했습니다: ${path}`, { cause })
  }
}
/** 같은 중단 신호 안에서 연결 실패 GET만 한 번 재시도합니다. */
export async function fetchPresentationSource(url: URL, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    init.signal?.throwIfAborted()
    try {
      const response = await fetch(url, init)
      if (response.status >= 500) {
        await response.body?.cancel()
        throw new PresentationUpstreamError(url.pathname, new Error(`HTTP ${response.status}`))
      }
      return response
    } catch (error) {
      if (init.signal?.aborted) throw error
      if (!isPresentationTransportFailure(error)) throw error
      if ((init.method ?? 'GET') === 'GET' && attempt === 0) continue
      throw new PresentationUpstreamError(url.pathname, error)
    }
  }
}
