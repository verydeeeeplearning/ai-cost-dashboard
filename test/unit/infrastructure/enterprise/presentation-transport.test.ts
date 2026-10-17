import { afterEach, expect, it, vi } from 'vitest'
import { fetchPresentationSource } from '@/infrastructure/enterprise/presentation-upstream'
import {
  handlePresentationHub,
  installPresentationHubRuntime,
} from '@/infrastructure/enterprise/presentation-hub-runtime'
import { PlatformError } from '@/application/platform/platform-errors'

const origin = 'http://localhost:56632'
const query = new URLSearchParams({
  organizationId: 'org',
  dataMode: 'demo',
  presentationSession: 'session',
  dataset: 'version',
})
const request = (extra = '') =>
  new Request(origin + '/api/enterprise/presentation?' + query + extra, {
    headers: { host: 'localhost:56632' },
  })
function install(handle: () => Promise<Response>) {
  installPresentationHubRuntime({
    origin,
    bootstrap: {
      organizationId: 'org',
      dataMode: 'demo',
      sessionId: 'session',
      datasetVersion: 'version',
      organizationName: '기업',
      families: [],
      departments: [],
    },
    handle,
  })
}
afterEach(() => vi.unstubAllGlobals())
it('CSV GET은 명시적인 내보내기 POST를 안내하며 실행하지 않습니다', async () => {
  const handle = vi.fn(async () => new Response('csv'))
  install(handle)
  const response = await handlePresentationHub(request('&format=csv'))
  expect(response.status).toBe(405)
  expect(response.headers.get('allow')).toBe('POST')
  expect(handle).not.toHaveBeenCalled()
})
it('실제 무결성 거부와 일시적인 연결 실패를 서로 다른 상태로 전달합니다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  install(async () => {
    throw new TypeError('fetch failed', { cause: { code: 'UND_ERR_SOCKET' } })
  })
  const unavailable = await handlePresentationHub(request())
  expect(unavailable.status).toBe(503)
  expect(await unavailable.json()).toMatchObject({ code: 'UPSTREAM_UNAVAILABLE', retryable: true })
  install(async () => {
    throw new PlatformError('INTEGRITY_VIOLATION')
  })
  expect((await handlePresentationHub(request())).status).toBe(409)
  vi.restoreAllMocks()
})
it('연결이 끊긴 GET만 한 번 더 읽고 POST는 자동 반복하지 않습니다', async () => {
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('fetch failed'))
    .mockResolvedValueOnce(new Response('ok'))
  vi.stubGlobal('fetch', fetcher)
  expect(await (await fetchPresentationSource(new URL(origin + '/read'))).text()).toBe('ok')
  expect(fetcher).toHaveBeenCalledTimes(2)
  fetcher.mockReset().mockRejectedValue(new TypeError('fetch failed'))
  await expect(
    fetchPresentationSource(new URL(origin + '/write'), { method: 'POST' }),
  ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' })
  expect(fetcher).toHaveBeenCalledTimes(1)
})
it('권한 거부는 재시도하지 않고 같은 중단 신호와 총 기한을 보존합니다', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new AbortController()
  expect(
    (await fetchPresentationSource(new URL(origin), { signal: controller.signal })).status,
  ).toBe(403)
  expect(fetcher).toHaveBeenCalledTimes(1)
  controller.abort()
  await expect(
    fetchPresentationSource(new URL(origin), { signal: controller.signal }),
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetcher).toHaveBeenCalledTimes(1)
})
